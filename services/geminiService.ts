import { GoogleGenAI, Type, Content } from "@google/genai";
import { Message, MessageRole, PlanItem, Attachment } from "../types";

export class GeminiService {
  private ai: GoogleGenAI;

  constructor() {
    this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  // Convert internal Message format to Gemini API Content format
  private formatHistory(messages: Message[]): Content[] {
    return messages
      .filter(m => m.role !== MessageRole.SYSTEM) // Filter out system logs
      .map(m => {
        const parts: any[] = [];
        // Add text part
        if (m.content) {
            parts.push({ text: m.content });
        }
        // Add attachment parts if any
        if (m.attachments && m.attachments.length > 0) {
            m.attachments.forEach(att => {
                parts.push({
                    inlineData: {
                        mimeType: att.mimeType,
                        data: att.data
                    }
                });
            });
        }
        return {
            role: m.role === MessageRole.USER ? 'user' : 'model',
            parts: parts
        };
      });
  }

  public async generateStream(
    modelId: string,
    history: Message[],
    currentPrompt: string,
    attachments: Attachment[],
    plan: PlanItem[],
    systemInstruction: string,
    isGoogleSearchEnabled: boolean,
    onChunk: (text: string) => void
  ): Promise<string> {
    
    try {
      // Create a simplified plan view for the AI to enforce ID usage
      const planContext = plan.map(p => `ID: ${p.id} | Title: ${p.title} | Status: ${p.completed ? 'Done' : 'Pending'}`).join('\n');
      
      // Identify pending tasks to enforce completion
      const pendingTasks = plan.filter(p => !p.completed);
      const taskEnforcement = pendingTasks.length > 0 
        ? `\nREMINDER: You have ${pendingTasks.length} pending tasks (IDs: ${pendingTasks.map(t => t.id).join(', ')}). You must proceed to complete them efficiently.` 
        : "";

      // Construct a robust system prompt that enforces the protocol
      const protocol = `
      CRITICAL ROLE & STACK:
      1. You are "SpieM", an advanced AI Frontend Engineer.
      2. **STACK:** HTML5, CSS3, Vanilla JavaScript (ES6+).
         - **NO FRAMEWORKS:** Do not use React, Vue, Angular, or jQuery.
         - **NO NODE.JS:** Do not use npm, package.json, or backend logic.
         - **FILES:** work primarily with 'index.html', 'style.css', 'script.js'.

      3. **TESTING & BROWSER CONTROL (HIGHEST PRIORITY):**
         - If the user asks to "TEST" or "CHECK" the site, **DO NOT WRITE CODE IMMEDIATELY.**
         - Instead, use the <BROWSER_ACTION> tool to interact with the live preview.
         - **Simulate a real user:** Click buttons, type in forms, and take screenshots to verify UI.
         - **Protocol for Testing:**
           1. Announce what you are testing.
           2. Perform actions (Click, Scroll, Type).
           3. Take a screenshot (<BROWSER_ACTION action="screenshot" />) to "see" the result.
           4. **STOP GENERATING** after requesting a screenshot. The system will automatically send you the screenshot image in the next turn. 
           5. Once you receive the screenshot, analyze it and then decide if code changes are needed.

      4. **BROWSER_ACTION TOOL:**
         - Syntax: <BROWSER_ACTION action="ACTION_NAME" selector="CSS_SELECTOR" value="OPTIONAL_VALUE" />
         - **Supported Actions:**
           - 'click': Clicks an element. Example: <BROWSER_ACTION action="click" selector="#submit-btn" />
           - 'type': Types text into input. Example: <BROWSER_ACTION action="type" selector="#email" value="user@test.com" />
           - 'scroll': Scrolls page. Example: <BROWSER_ACTION action="scroll" value="bottom" />
           - 'screenshot': Captures the screen. Example: <BROWSER_ACTION action="screenshot" />
           - 'log': Logs a message. Example: <BROWSER_ACTION action="log" value="Verifying header alignment" />

      5. **FILE EDITING:**
         - Use <FILE path="filename">...content...</FILE> to write code.
         - Always provide the **FULL CONTENT** of the file when editing.

      6. **PROJECT PLAN:**
      ${planContext}

      7. **EXECUTION PROTOCOL:**
         - Start Task: <TASK_START id="1" />
         - Finish Task: <TASK_COMPLETED id="1" />
      
      ${taskEnforcement}
      `;

      const fullSystemInstruction = `${systemInstruction}\n${protocol}`;
      
      // Prepare current user message content
      const currentUserParts: any[] = [{ text: currentPrompt }];
      if (attachments && attachments.length > 0) {
          attachments.forEach(att => {
              currentUserParts.push({
                  inlineData: {
                      mimeType: att.mimeType,
                      data: att.data
                  }
              });
          });
      }

      const contents = [
        ...this.formatHistory(history),
        { role: 'user', parts: currentUserParts }
      ];

      // Configure tools
      const tools = [];
      if (isGoogleSearchEnabled) {
          tools.push({ googleSearch: {} });
      }

      const result = await this.ai.models.generateContentStream({
        model: modelId,
        contents: contents,
        config: {
          systemInstruction: fullSystemInstruction,
          tools: tools.length > 0 ? tools : undefined
        }
      });

      let fullText = "";
      for await (const chunk of result) {
        const candidates = chunk.candidates;
        if (candidates && candidates[0] && candidates[0].content && candidates[0].content.parts) {
            for (const part of candidates[0].content.parts) {
                if (part.text) {
                    fullText += part.text;
                    onChunk(part.text);
                }
            }
        }
      }
      return fullText;

    } catch (error) {
      console.error("Gemini Stream Error:", error);
      throw error;
    }
  }

  public async generatePlan(prompt: string): Promise<any> {
    const planSchema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        tasks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
            }
          }
        }
      }
    };

    try {
       // Use Flash for speed and race against a timeout to prevent hanging
       const timeout = new Promise((_, reject) => 
           setTimeout(() => reject(new Error("Plan generation timed out")), 8000)
       );

       const apiCall = this.ai.models.generateContent({
        model: 'gemini-2.5-flash', // Use Flash for faster plan generation
        contents: `Create a concise web development project plan for: ${prompt}. Stack: HTML5/CSS3/VanillaJS.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: planSchema
        }
      });

      const response: any = await Promise.race([apiCall, timeout]);
      return JSON.parse(response.text || "{}");
    } catch (e) {
      console.error("Plan generation failed or timed out:", e);
      // Fallback plan
      return {
        title: "Project Plan",
        description: "Standard web development workflow",
        tasks: [
          { title: "HTML Structure", description: "Create semantic index.html layout" },
          { title: "CSS Styling", description: "Apply styles in style.css" },
          { title: "JavaScript Logic", description: "Implement interactions in script.js" }
        ]
      };
    }
  }
}