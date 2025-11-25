import React, { useState, useRef, useEffect } from 'react';
import { Message, MessageRole, File, TabOption, PlanItem, ChatSession, Checkpoint, Attachment, MessageBlock, FileChange } from './types';
import { INITIAL_FILES } from './constants';
import { GeminiService } from './services/geminiService';

import { Send, Mic, Wrench, Play, Code, Layout, Bot, Image as ImageIcon, History, Plus, Paperclip, StopCircle, Globe, X, Eye, FilePlus, FileEdit, CheckCircle2, Loader2, Save, RotateCcw, Box, MousePointer2, Camera, AlertTriangle, Sparkles } from 'lucide-react';

import PlanPanel from './components/Layout/PlanPanel';
import FileExplorer from './components/Workspace/FileExplorer';
import CodeEditor from './components/Workspace/CodeEditor';
import MarkdownRenderer from './components/Shared/MarkdownRenderer';

// Declare html2canvas globally
declare global {
  interface Window {
    html2canvas: (element: HTMLElement, options?: any) => Promise<HTMLCanvasElement>;
  }
}

const App: React.FC = () => {
  // State
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<Record<string, File>>(INITIAL_FILES);
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [activeTab, setActiveTab] = useState<TabOption>(TabOption.PREVIEW);
  const [selectedFile, setSelectedFile] = useState<string | null>('index.html');
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  
  // Settings
  const [isThinkMode, setIsThinkMode] = useState(false);
  const [isGoogleSearch, setIsGoogleSearch] = useState(false);
  
  // Session / History
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  
  // UI State
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isPlanCollapsed, setIsPlanCollapsed] = useState(false);
  const [isDiffMode, setIsDiffMode] = useState(false);
  const [previousFileContent, setPreviousFileContent] = useState<string | null>(null);
  const [isWatchMode, setIsWatchMode] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false); // New state for screenshot phase
  const [isMicListening, setIsMicListening] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);

  // Browser Interaction State
  const [cursorPos, setCursorPos] = useState<{x: number, y: number} | null>(null);
  const [isScreenshotFlash, setIsScreenshotFlash] = useState(false);

  // Streaming Buffers
  const streamBufferRef = useRef('');
  const activeFileTagRef = useRef<{ path: string, content: string } | null>(null);
  const stopSignalRef = useRef(false);
  const autoActionRef = useRef<{ type: 'screenshot' | 'fix', payload?: any } | null>(null);
  
  // Ref for WatchMode to be accessible inside closures (stream callbacks)
  const isWatchModeRef = useRef(isWatchMode);
  const isProcessingRef = useRef(isProcessing);
  
  // Browser Control Refs
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const geminiService = useRef(new GeminiService());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync ref with state
  useEffect(() => {
    isWatchModeRef.current = isWatchMode;
  }, [isWatchMode]);

  useEffect(() => {
    isProcessingRef.current = isProcessing;
  }, [isProcessing]);

  // Load Sessions from LocalStorage
  useEffect(() => {
    const saved = localStorage.getItem('spiem_sessions');
    if (saved) {
        try {
            setSessions(JSON.parse(saved));
        } catch (e) { console.error("Failed to load sessions", e); }
    }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, messages.length, isProcessing, isCapturing]);

  // --- Listen for Preview Errors ---
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
        if (event.data && event.data.type === 'PREVIEW_ERROR') {
            // CRITICAL FIX: Ignore errors while AI is generating (partial code causes syntax errors)
            if (isProcessingRef.current) return;

            const errorMsg = event.data.message;
            
            // Prevent duplicate adjacent error messages to avoid spamming the chat
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isError && lastMsg.content === errorMsg) {
                    return prev;
                }
                
                const newMsg: Message = {
                    id: Date.now().toString(),
                    role: MessageRole.SYSTEM,
                    content: errorMsg,
                    timestamp: Date.now(),
                    isError: true
                };
                return [...prev, newMsg];
            });
        }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // --- Auto-Action Loop (Chained AI Calls) ---
  useEffect(() => {
      // If processing just finished and we have a pending auto-action (like screenshot)
      if (!isProcessing && autoActionRef.current) {
          const action = autoActionRef.current;
          autoActionRef.current = null; // Clear trigger

          if (action.type === 'screenshot') {
             captureAndSendScreenshot();
          } else if (action.type === 'fix') {
             handleAutoFix(action.payload);
          }
      }
  }, [isProcessing]);

  const captureAndSendScreenshot = async () => {
      if (!iframeRef.current || !iframeRef.current.contentWindow || !window.html2canvas) {
          addLog("Screenshot failed: missing dependencies");
          setIsCapturing(false);
          return;
      }

      try {
          addLog("Capturing screenshot for AI...");
          setIsScreenshotFlash(true);
          setTimeout(() => setIsScreenshotFlash(false), 200);

          const body = iframeRef.current.contentWindow.document.body;
          const canvas = await window.html2canvas(body, {
              useCORS: true,
              logging: false,
              height: body.scrollHeight,
              windowHeight: body.scrollHeight
          });

          const base64Data = canvas.toDataURL('image/png').split(',')[1];
          
          // Send as a User message (representing the system/tool output)
          const screenshotMsg: Message = {
              id: Date.now().toString(),
              role: MessageRole.USER,
              content: "Screenshot captured. Analyze the visual state.",
              attachments: [{ mimeType: 'image/png', data: base64Data }],
              timestamp: Date.now()
          };

          setMessages(prev => [...prev, screenshotMsg]);
          
          // Trigger AI Analysis
          await processAiTurn(screenshotMsg);

      } catch (e) {
          console.error("Screenshot Error:", e);
          const errorMsg: Message = {
              id: Date.now().toString(),
              role: MessageRole.SYSTEM,
              content: `Failed to capture screenshot: ${e}`,
              timestamp: Date.now(),
              isError: true
          };
          setMessages(prev => [...prev, errorMsg]);
      } finally {
          setIsCapturing(false); // Release the capturing state once handed off to AI or failed
      }
  };


  // --- Browser Action Handler ---
  const executeBrowserAction = (action: string, selector?: string, value?: string) => {
      if (!iframeRef.current || !iframeRef.current.contentWindow) return;
      const doc = iframeRef.current.contentWindow.document;

      try {
          if (action === 'click' && selector) {
              const el = doc.querySelector(selector) as HTMLElement;
              if (el) {
                  const rect = el.getBoundingClientRect();
                  // Simulate cursor movement visual
                  setCursorPos({ 
                      x: rect.left + rect.width / 2, 
                      y: rect.top + rect.height / 2 
                  });
                  
                  // Reset cursor after animation
                  setTimeout(() => setCursorPos(null), 1000);

                  setTimeout(() => {
                      el.click();
                      el.focus();
                  }, 500); // Delay click slightly for visual realism
                  
                  addLog(`Browser: Clicked ${selector}`);
              } else {
                  addLog(`Browser: Element ${selector} not found`);
              }
          } else if (action === 'type' && selector && value) {
              const el = doc.querySelector(selector) as HTMLInputElement;
              if (el) {
                  const rect = el.getBoundingClientRect();
                  setCursorPos({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
                  setTimeout(() => setCursorPos(null), 1000);

                  el.value = value;
                  el.dispatchEvent(new Event('input', { bubbles: true }));
                  el.dispatchEvent(new Event('change', { bubbles: true }));
                  addLog(`Browser: Typed "${value}" into ${selector}`);
              }
          } else if (action === 'scroll') {
               if (value === 'bottom') {
                   doc.documentElement.scrollTop = doc.documentElement.scrollHeight;
               } else {
                   doc.documentElement.scrollTop = 0;
               }
          } else if (action === 'screenshot') {
               // Schedule screenshot for after the current stream ends
               autoActionRef.current = { type: 'screenshot' };
               setIsCapturing(true); // Maintain busy state in UI
               addLog("Browser: Scheduled screenshot capture...");
          } else if (action === 'log') {
               console.log(`[AI Browser Log]: ${value}`);
          }
      } catch (e) {
          console.error("Browser Action Failed", e);
      }
  };

  // --- Handlers ---

  const handleStop = () => {
    stopSignalRef.current = true;
    setIsProcessing(false);
    setIsCapturing(false);
    addLog("Generation stopped by user.");
  };

  // Reusable function to trigger AI generation
  const processAiTurn = async (userMessage: Message, activePlan?: PlanItem[]) => {
    // Prepare Placeholder AI Message
    const aiMsgId = (Date.now() + 1).toString();
    const placeholderAiMsg: Message = {
        id: aiMsgId,
        role: MessageRole.ASSISTANT,
        content: '', 
        uiBlocks: [{ type: 'text', content: '' }], 
        timestamp: Date.now(),
    };

    setMessages(prev => [...prev, placeholderAiMsg]);
    setIsProcessing(true);
    setIsToolsOpen(false);
    stopSignalRef.current = false;

    // Capture initial state for diffing
    const initialFilesSnapshot = { ...files };
    const turnChangesMap = new Map<string, FileChange>();

    let fullRawContent = ''; 
    let currentUiBlocks: MessageBlock[] = [{ type: 'text', content: '' }];

    const updateAiState = () => {
        setMessages(prev => prev.map(m => 
            m.id === aiMsgId ? { ...m, content: fullRawContent, uiBlocks: [...currentUiBlocks] } : m
        ));
    };

    try {
        streamBufferRef.current = ''; 
        activeFileTagRef.current = null;

        await geminiService.current.generateStream(
            isThinkMode 
                ? 'models/gemini-3-pro-preview' 
                : 'models/gemini-2.5-flash',
            messages, // history
            userMessage.content,
            userMessage.attachments || [],
            activePlan || plan, // Use active plan if provided (freshly generated), otherwise state
            "You are SpieM, an expert Frontend Developer.",
            isGoogleSearch,
            (chunk) => {
                if (stopSignalRef.current) return;

                streamBufferRef.current += chunk;
                fullRawContent += chunk;

                // --- STREAM PARSER ---
                let parsing = true;
                while (parsing) {
                    parsing = false;

                    // 1. Check for Tag Start
                    const tagStartMatch = streamBufferRef.current.match(/<(TASK_START|TASK_COMPLETED|FILE|BROWSER_ACTION)/);
                    
                    if (tagStartMatch && tagStartMatch.index !== undefined) {
                        // Found a potential tag start
                        if (!activeFileTagRef.current) {
                            const textBefore = streamBufferRef.current.substring(0, tagStartMatch.index);
                            if (textBefore) {
                                const lastBlock = currentUiBlocks[currentUiBlocks.length - 1];
                                if (lastBlock.type === 'text') {
                                    lastBlock.content += textBefore;
                                } else {
                                    currentUiBlocks.push({ type: 'text', content: textBefore });
                                }
                            }
                        }
                        
                        // Handle File Content Capture
                        if (activeFileTagRef.current) {
                             const endTagIndex = streamBufferRef.current.indexOf('</FILE>');
                             if (endTagIndex !== -1) {
                                // FOUND END OF FILE
                                const newContent = streamBufferRef.current.substring(0, endTagIndex);
                                activeFileTagRef.current.content += newContent;
                                
                                const finalContent = activeFileTagRef.current.content;
                                const path = activeFileTagRef.current.path;
                                
                                // Calc Stats
                                const oldFile = initialFilesSnapshot[path];
                                const oldContent = oldFile ? oldFile.content : '';
                                const status = oldFile ? 'modified' : 'created';
                                
                                const newLines = finalContent.split('\n');
                                const oldLines = oldContent ? oldContent.split('\n') : [];
                                const newSet = new Set(newLines);
                                const oldSet = new Set(oldLines);
                                const added = newLines.filter(l => !oldSet.has(l)).length;
                                const removed = oldLines.filter(l => !newSet.has(l)).length;

                                turnChangesMap.set(path, { path, status, added, removed });

                                updateFile(path, () => finalContent);
                                addLog(`Saved ${path} (+${added} -${removed})`);
                                
                                // Update the Pending UI Action to Completed
                                for (let i = currentUiBlocks.length - 1; i >= 0; i--) {
                                    const block = currentUiBlocks[i];
                                    if (block.type === 'action' && block.action.type === 'file' && block.action.content.includes(path) && block.action.status === 'pending') {
                                        block.action.status = 'completed';
                                        block.action.content = `Edited ${path}`;
                                        break;
                                    }
                                }
                                
                                // Advance buffer past </FILE>
                                streamBufferRef.current = streamBufferRef.current.substring(endTagIndex + 7);
                                activeFileTagRef.current = null;
                                parsing = true; 
                             } else {
                                 const safeEndIndex = streamBufferRef.current.lastIndexOf('<');
                                 if (safeEndIndex > 0) {
                                     const safeChunk = streamBufferRef.current.substring(0, safeEndIndex);
                                     activeFileTagRef.current.content += safeChunk;
                                     // REAL-TIME UPDATE
                                     // CRITICAL FIX: Capture content by value to avoid null ref in async state update
                                     const currentContent = activeFileTagRef.current.content;
                                     updateFile(activeFileTagRef.current.path, () => currentContent);
                                     streamBufferRef.current = streamBufferRef.current.substring(safeEndIndex);
                                 }
                                 parsing = false;
                             }
                        } else {
                            // NOT inside a file. Process the tag found at start.
                            
                            // Advance buffer to the tag
                            if (tagStartMatch.index && tagStartMatch.index > 0) {
                                streamBufferRef.current = streamBufferRef.current.substring(tagStartMatch.index);
                            }

                            // Try to match the FULL tag opening
                            const fullTagMatch = streamBufferRef.current.match(/^<((?:TASK_START|TASK_COMPLETED|FILE|BROWSER_ACTION)[^>]*?)\/?>/);
                            
                            if (fullTagMatch) {
                                const tagContent = fullTagMatch[1];
                                const isFile = tagContent.startsWith('FILE');
                                const isTaskStart = tagContent.startsWith('TASK_START');
                                const isTaskComp = tagContent.startsWith('TASK_COMPLETED');
                                const isBrowserAction = tagContent.startsWith('BROWSER_ACTION');
                                
                                // Remove tag from buffer
                                streamBufferRef.current = streamBufferRef.current.substring(fullTagMatch[0].length);
                                
                                if (isTaskStart) {
                                    const idMatch = tagContent.match(/id="([^"]+)"/);
                                    if (idMatch) {
                                        const taskId = idMatch[1];
                                        setPlan(prev => prev.map(p => {
                                            if (p.id === taskId) return { ...p, inProgress: true };
                                            return { ...p, inProgress: false };
                                        }));
                                        currentUiBlocks.push({ type: 'action', action: { type: 'task', content: `Starting task ${taskId}...`, status: 'pending' } });
                                        currentUiBlocks.push({ type: 'text', content: '' });
                                    }
                                } else if (isTaskComp) {
                                    const idMatch = tagContent.match(/id="([^"]+)"/);
                                    if (idMatch) {
                                        const taskId = idMatch[1];
                                        setPlan(prev => prev.map(p => p.id === taskId ? { ...p, completed: true, inProgress: false } : p));
                                        currentUiBlocks.push({ type: 'action', action: { type: 'task', content: `Completed task ${taskId}`, status: 'completed' } });
                                        currentUiBlocks.push({ type: 'text', content: '' });
                                    }
                                } else if (isFile) {
                                    const pathMatch = tagContent.match(/path="([^"]+)"/);
                                    if (pathMatch) {
                                        const path = pathMatch[1];
                                        activeFileTagRef.current = { path, content: '' };
                                        
                                        currentUiBlocks.push({ type: 'action', action: { type: 'file', content: `Editing ${path}...`, status: 'pending' } });
                                        currentUiBlocks.push({ type: 'text', content: '' });

                                        // Switch Tab if Watching
                                        if (isWatchModeRef.current) {
                                            setActiveTab(TabOption.CODE);
                                            setSelectedFile(path);
                                        }
                                    }
                                } else if (isBrowserAction) {
                                    // Handle BROWSER_ACTION
                                    const actionMatch = tagContent.match(/action="([^"]+)"/);
                                    const selectorMatch = tagContent.match(/selector="([^"]+)"/);
                                    const valueMatch = tagContent.match(/value="([^"]+)"/);
                                    
                                    if (actionMatch) {
                                        const action = actionMatch[1];
                                        const selector = selectorMatch ? selectorMatch[1] : undefined;
                                        const value = valueMatch ? valueMatch[1] : undefined;
                                        
                                        // Execute action
                                        executeBrowserAction(action, selector, value);
                                        
                                        // Update UI
                                        let displayContent = `Browser: ${action}`;
                                        if (selector) displayContent += ` on ${selector}`;
                                        if (action === 'screenshot') displayContent = "Capturing Screenshot...";

                                        currentUiBlocks.push({ type: 'action', action: { type: 'browser', content: displayContent, status: 'completed' } });
                                        currentUiBlocks.push({ type: 'text', content: '' });
                                        
                                        // Switch to Preview if AI interacts
                                        setActiveTab(TabOption.PREVIEW);
                                    }
                                }
                                parsing = true; // Continue
                            } else {
                                // Incomplete tag, wait
                                parsing = false;
                            }
                        }
                    } else {
                        // No tag start found in buffer.
                        if (activeFileTagRef.current) {
                             // Inside file, no </FILE> seen yet. Append safe content.
                             const ltIndex = streamBufferRef.current.indexOf('<');
                             if (ltIndex === -1) {
                                 activeFileTagRef.current.content += streamBufferRef.current;
                                 streamBufferRef.current = '';
                             } else {
                                 const safe = streamBufferRef.current.substring(0, ltIndex);
                                 activeFileTagRef.current.content += safe;
                                 streamBufferRef.current = streamBufferRef.current.substring(ltIndex);
                             }
                             // REAL-TIME UPDATE
                             // CRITICAL FIX: Capture content by value
                             const currentContent = activeFileTagRef.current.content;
                             updateFile(activeFileTagRef.current.path, () => currentContent);
                        } else {
                            // Regular text. Append all unless it ends in partial tag <
                            const partialTagMatch = streamBufferRef.current.match(/<[^>]*$/);
                            if (!partialTagMatch) {
                                const lastBlock = currentUiBlocks[currentUiBlocks.length - 1];
                                if (lastBlock.type === 'text') {
                                    lastBlock.content += streamBufferRef.current;
                                } else {
                                    currentUiBlocks.push({ type: 'text', content: streamBufferRef.current });
                                }
                                streamBufferRef.current = '';
                            } else {
                                const safePart = streamBufferRef.current.substring(0, partialTagMatch.index);
                                if (safePart) {
                                    const lastBlock = currentUiBlocks[currentUiBlocks.length - 1];
                                    if (lastBlock.type === 'text') {
                                        lastBlock.content += safePart;
                                    }
                                    streamBufferRef.current = streamBufferRef.current.substring(partialTagMatch.index!);
                                }
                            }
                        }
                    }
                }
                
                updateAiState();
            }
        );

        // Final flush logic
        if (streamBufferRef.current && !activeFileTagRef.current) {
             const lastBlock = currentUiBlocks[currentUiBlocks.length - 1];
             if (lastBlock.type === 'text') {
                 lastBlock.content += streamBufferRef.current;
             }
             updateAiState();
        }

        // --- Generate Checkpoint & Summary Block ---
        const cpId = Date.now().toString();
        const description = `Auto-save: ${userMessage.content.slice(0, 30)}...`;
        
        setFiles(currentFiles => {
             const newCp: Checkpoint = {
                id: cpId,
                timestamp: Date.now(),
                description,
                files: currentFiles
             };
             setCheckpoints(prev => [newCp, ...prev]);
             return currentFiles;
        });

        if (turnChangesMap.size > 0) {
            const changes = Array.from(turnChangesMap.values());
            currentUiBlocks.push({
                type: 'summary',
                summary: {
                    checkpointId: cpId,
                    timestamp: Date.now(),
                    changes: changes
                }
            });
            updateAiState();
        }

    } catch (error) {
        if (!stopSignalRef.current) {
            addLog(`Error: ${error}`);
            currentUiBlocks.push({ type: 'action', action: { type: 'error', content: `Error: ${error}`, status: 'failed' } });
            updateAiState();
        }
    } finally {
        setIsProcessing(false);
        setPlan(prev => prev.map(p => ({ ...p, inProgress: false })));
        activeFileTagRef.current = null;
    }
  };

  const handleSendMessage = async () => {
    if ((!input.trim() && pendingAttachments.length === 0) || isProcessing || isCapturing) return;

    const currentAttachments = [...pendingAttachments];
    setPendingAttachments([]); // Clear pending

    const userMsg: Message = {
      id: Date.now().toString(),
      role: MessageRole.USER,
      content: input,
      attachments: currentAttachments,
      timestamp: Date.now()
    };
    
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    
    // Initial Plan Generation (Special Case for first message only)
    let initialPlan: PlanItem[] | undefined = undefined;
    if (messages.length === 0) {
         setIsProcessing(true);
         
         // Insert Feedback Message
         const planMsgId = 'plan-gen-' + Date.now();
         setMessages(prev => [...prev, {
             id: planMsgId,
             role: MessageRole.SYSTEM,
             content: "Analyzing requirements and generating project plan...",
             timestamp: Date.now()
         }]);

         try {
             // Added robust timeout logic inside generatePlan to ensure this never hangs
             const planData = await geminiService.current.generatePlan(input);
             
             if (planData.tasks && Array.isArray(planData.tasks)) {
                 initialPlan = planData.tasks.map((t: any, i: number) => ({
                     id: (i + 1).toString(),
                     title: t.title,
                     description: t.description,
                     completed: false
                 }));
                 setPlan(initialPlan || []);
                 
                 // Update feedback message to success
                 setMessages(prev => prev.map(m => 
                    m.id === planMsgId 
                    ? { ...m, content: "Project Plan initialized." }
                    : m
                 ));
             } else {
                 throw new Error("Invalid plan data");
             }
         } catch (e) {
             console.error("Plan generation failed", e);
             // Fallback Plan
             initialPlan = [
                { id: "1", title: "Setup Project", description: "Initialize HTML/CSS/JS files", completed: false },
                { id: "2", title: "Implement Features", description: "Code core functionality", completed: false },
                { id: "3", title: "Test & Review", description: "Verify using browser actions", completed: false }
             ];
             setPlan(initialPlan);

             setMessages(prev => prev.map(m => 
                m.id === planMsgId 
                ? { ...m, content: "Plan generation timed out, using default workflow." }
                : m
             ));
         }
    }

    await processAiTurn(userMsg, initialPlan);
  };

  const handleAutoFix = async (errorText: string) => {
      if (isProcessing) return;
      const prompt = `Fix this error occurring in the preview: ${errorText}`;
      const userMsg: Message = {
          id: Date.now().toString(),
          role: MessageRole.USER,
          content: prompt,
          timestamp: Date.now()
      };
      setMessages(prev => [...prev, userMsg]);
      await processAiTurn(userMsg);
  };

  const createCheckpoint = (description: string) => {
      const cp: Checkpoint = {
          id: Date.now().toString(),
          timestamp: Date.now(),
          description,
          files: JSON.parse(JSON.stringify(files))
      };
      setCheckpoints(prev => [cp, ...prev]);
  };

  const restoreCheckpoint = (cp: Checkpoint) => {
      if (!window.confirm(`Are you sure you want to restore checkpoint "${cp.description}"?\n\nAll unsaved changes made after this point will be lost.`)) {
          return;
      }
      
      const restoredFiles = JSON.parse(JSON.stringify(cp.files));
      setFiles(restoredFiles);
      addLog(`Restored checkpoint: ${cp.description}`);
      
      if (selectedFile && restoredFiles[selectedFile]) {
      } else if (selectedFile) {
         setSelectedFile('index.html');
      }
  };

  const addLog = (text: string) => {
      console.log(`[SpieM Log]: ${text}`);
  };

  const updateFile = (path: string, modifier: (content: string) => string) => {
      setFiles(prev => {
          const file = prev[path] || { name: path, content: '', language: path.split('.').pop() || 'txt' };
          const newContent = modifier(file.content);
          return {
              ...prev,
              [path]: { ...file, content: newContent }
          };
      });
  };
  
  // --- Preview Generator for Vanilla HTML/CSS/JS ---
  const getPreviewHtml = () => {
    let html = files['index.html']?.content || '';
    const css = files['style.css']?.content || '';
    const js = files['script.js']?.content || '';

    // Error Interceptor Script
    const errorInterceptor = `
    <script>
      (function() {
        const sendError = (error) => {
          window.parent.postMessage({ type: 'PREVIEW_ERROR', message: error }, '*');
        };
        
        window.onerror = function(msg, url, line, col, error) {
          sendError("Runtime Error: " + msg + " (Line " + line + ")");
          return false;
        };

        const originalConsoleError = console.error;
        console.error = function(...args) {
          const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
          sendError("Console Error: " + msg);
          originalConsoleError.apply(console, args);
        };
      })();
    </script>
    `;

    // Inject CSS
    if (html.includes('<link rel="stylesheet" href="style.css">')) {
        html = html.replace('<link rel="stylesheet" href="style.css">', `<style>${css}</style>`);
    } else {
        html = html.replace('</head>', `<style>${css}</style></head>`);
    }

    // Inject Image Assets (Replacer)
    Object.keys(files).forEach(filename => {
        const file = files[filename];
        const ext = filename.split('.').pop()?.toLowerCase();
        if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext || '')) {
            const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
            const dataUri = `data:${mime};base64,${file.content}`;
            
            // Replace in HTML src="..."
            const escapedName = filename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regexHtml = new RegExp(`src=["'](./)?${escapedName}["']`, 'g');
            html = html.replace(regexHtml, `src="${dataUri}"`);
            
            // Replace in CSS url(...) (which is now inside <style> in html)
            const regexCss = new RegExp(`url\\(['"]?(./)?${escapedName}['"]?\\)`, 'g');
            html = html.replace(regexCss, `url('${dataUri}')`);
        }
    });

    // Inject JS & Error Interceptor
    // Inject interceptor before any other scripts
    html = html.replace('<head>', `<head>${errorInterceptor}`);

    if (html.includes('<script src="script.js"></script>')) {
        html = html.replace('<script src="script.js"></script>', `<script>${js}</script>`);
    } else {
        html = html.replace('</body>', `<script>${js}</script></body>`);
    }

    return html;
  };

  // --- Mic Logic ---
  const handleMicClick = () => {
    if (isMicListening) {
        setIsMicListening(false);
        return;
    }
    if (!('webkitSpeechRecognition' in window)) {
        alert("Speech recognition not supported in this browser. Try Chrome.");
        return;
    }
    setIsMicListening(true);
    const recognition = new (window as any).webkitSpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US'; 
    recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setInput(prev => prev + (prev ? ' ' : '') + transcript);
        setIsMicListening(false);
    };
    recognition.onerror = () => setIsMicListening(false);
    recognition.onend = () => setIsMicListening(false);
    recognition.start();
  };

  // --- File Upload Logic ---
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
          const reader = new FileReader();
          reader.onload = () => {
              const base64String = reader.result as string;
              const base64Data = base64String.split(',')[1];
              setPendingAttachments(prev => [...prev, { mimeType: file.type, data: base64Data }]);
              addLog(`Attached: ${file.name}`);
          };
          reader.readAsDataURL(file);
      } catch (err) { console.error(err); }
      if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeAttachment = (index: number) => {
      setPendingAttachments(prev => prev.filter((_, i) => i !== index));
  };

  // --- Session Logic ---
  const handleNewChat = () => {
      const newSession: ChatSession = {
          id: Date.now().toString(),
          title: messages[0]?.content.slice(0, 30) || "Untitled Project",
          timestamp: Date.now(),
          messages,
          files,
          plan
      };
      const updatedSessions = [newSession, ...sessions];
      setSessions(updatedSessions);
      localStorage.setItem('spiem_sessions', JSON.stringify(updatedSessions));
      setMessages([]);
      setFiles(INITIAL_FILES);
      setPlan([]);
      setCheckpoints([]);
      addLog("Started new session.");
  };

  const loadSession = (session: ChatSession) => {
      setMessages(session.messages);
      setFiles(session.files);
      setPlan(session.plan);
      setIsHistoryOpen(false);
      addLog(`Loaded session: ${session.title}`);
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-bolt-dark text-neutral-200 font-sans">

      {/* LEFT COLUMN: Chat & Plan */}
      <aside className="w-[400px] flex flex-col border-r border-bolt-border bg-bolt-dark z-10 relative">
        
        {/* Header */}
        <div className="h-12 flex items-center justify-between px-4 border-b border-bolt-border">
           <div className="flex items-center gap-2">
                <Bot className="w-5 h-5 text-bolt-accent" />
                <span className="font-bold text-lg tracking-tight text-white">SpieM</span>
           </div>
           
           <div className="flex items-center gap-2">
               <div className="relative">
                   <button 
                        onClick={() => setIsHistoryOpen(!isHistoryOpen)}
                        className="p-2 hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-white transition-colors"
                        title="History"
                   >
                       <History className="w-4 h-4" />
                   </button>
                   {isHistoryOpen && (
                       <div className="absolute top-full right-0 mt-2 w-64 bg-bolt-gray border border-bolt-border rounded-lg shadow-xl z-50 max-h-96 overflow-y-auto">
                           <div className="p-2 text-xs font-semibold text-neutral-500 uppercase">Recent Projects</div>
                           {sessions.length === 0 && <div className="p-4 text-xs text-neutral-500 text-center">No history yet</div>}
                           {sessions.map(s => (
                               <button 
                                key={s.id}
                                onClick={() => loadSession(s)}
                                className="w-full text-left px-4 py-3 hover:bg-neutral-800 border-b border-neutral-800/50 last:border-0"
                               >
                                   <div className="text-sm text-white truncate">{s.title}</div>
                                   <div className="text-xs text-neutral-500">{new Date(s.timestamp).toLocaleDateString()}</div>
                               </button>
                           ))}
                       </div>
                   )}
               </div>
               
               <button 
                    onClick={handleNewChat}
                    className="p-2 hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-white transition-colors"
                    title="New Chat"
               >
                   <Plus className="w-4 h-4" />
               </button>
           </div>
        </div>

        {/* Plan Panel (Pinned) */}
        {plan.length > 0 && (
          <PlanPanel 
            plan={plan} 
            isCollapsed={isPlanCollapsed} 
            onToggleCollapse={() => setIsPlanCollapsed(!isPlanCollapsed)} 
          />
        )}

        {/* Chat History */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar bg-[#0A0A0A]">
          {messages.length === 0 && plan.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center opacity-50 space-y-4">
               <div className="w-16 h-16 bg-neutral-800 rounded-2xl flex items-center justify-center mb-2 animate-pulse-slow">
                 <Bot className="w-8 h-8 text-bolt-accent" />
               </div>
               <h3 className="text-lg font-medium text-white">SpieM Web Builder</h3>
               <p className="text-sm max-w-xs">Building standard HTML/CSS/JS websites with live interaction testing.</p>
            </div>
          )}
          
          {messages.map((msg) => (
            <div key={msg.id} className={`flex flex-col ${msg.role === MessageRole.USER ? 'items-end' : 'items-start'}`}>
               
               {/* Attachments */}
               {msg.attachments && msg.attachments.length > 0 && (
                   <div className="flex gap-2 mb-1 flex-wrap justify-end">
                       {msg.attachments.map((att, i) => (
                           <div key={i} className="text-xs bg-neutral-800 px-2 py-1 rounded border border-neutral-700 flex items-center gap-1">
                               <ImageIcon className="w-3 h-3 text-neutral-400" />
                               Image {i + 1}
                           </div>
                       ))}
                   </div>
               )}

               {msg.isError ? (
                   // Error Message Block
                   <div className="max-w-[95%] rounded-lg border border-red-900/50 bg-red-950/20 px-4 py-3 text-sm">
                       <div className="flex items-start gap-3">
                           <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                           <div className="flex-1">
                               <p className="text-red-200 font-mono text-xs break-all mb-2">{msg.content}</p>
                               <button 
                                onClick={() => handleAutoFix(msg.content)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-900/40 hover:bg-red-900/60 text-red-300 rounded text-xs transition-colors border border-red-800/50"
                               >
                                   <Sparkles className="w-3 h-3" /> Auto Fix
                               </button>
                           </div>
                       </div>
                   </div>
               ) : msg.role === MessageRole.SYSTEM ? (
                   <div className="text-xs text-neutral-500 my-2 flex items-center gap-2 px-2">
                       <Layout className="w-3 h-3" />
                       {msg.content}
                   </div>
               ) : (
                  <div className={`max-w-[95%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === MessageRole.USER 
                      ? 'bg-neutral-800 text-white rounded-br-none' 
                      : 'bg-transparent text-neutral-200 pl-0'
                  }`}>
                    
                    {/* Interleaved UI Blocks Rendering */}
                    {msg.uiBlocks && msg.uiBlocks.length > 0 ? (
                        <div className="flex flex-col gap-2">
                            {msg.uiBlocks.map((block, idx) => {
                                if (block.type === 'action') {
                                    const isBrowser = block.action.type === 'browser';
                                    return (
                                        <div key={idx} className={`flex items-center gap-2 text-xs p-2 rounded border w-full animate-in fade-in slide-in-from-bottom-1 ${
                                            isBrowser ? 'bg-purple-900/30 border-purple-800/50' : 'bg-neutral-900/50 border-neutral-800/50'
                                        }`}>
                                            {block.action.status === 'pending' ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin text-bolt-accent" />
                                            ) : block.action.status === 'completed' ? (
                                                isBrowser ? <MousePointer2 className="w-3.5 h-3.5 text-purple-400" /> : <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                                            ) : (
                                                <X className="w-3.5 h-3.5 text-red-500" />
                                            )}
                                            <span className={`${block.action.type === 'file' ? 'font-mono text-blue-300' : isBrowser ? 'text-purple-300' : 'text-neutral-300'} flex-1 truncate`}>
                                                {block.action.content}
                                            </span>
                                        </div>
                                    );
                                } else if (block.type === 'image') {
                                    return (
                                        <div key={idx} className="my-2 max-w-sm rounded-lg overflow-hidden border border-bolt-border">
                                            <img src={`data:${block.attachment.mimeType};base64,${block.attachment.data}`} alt="Generated" className="w-full" />
                                        </div>
                                    )
                                } else if (block.type === 'summary') {
                                    // CHECKPOINT & SUMMARY BLOCK
                                    return (
                                        <div key={idx} className="mt-4 bg-[#0d0d0d] border border-bolt-border rounded-lg overflow-hidden animate-in fade-in slide-in-from-bottom-2 shadow-lg">
                                            <div className="bg-neutral-900/50 px-3 py-2 border-b border-bolt-border flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <Box className="w-3.5 h-3.5 text-bolt-accent" />
                                                    <span className="text-xs font-semibold text-neutral-200">Checkpoint Saved</span>
                                                </div>
                                                <span className="text-[10px] text-neutral-500 font-mono">{new Date(block.summary.timestamp).toLocaleTimeString()}</span>
                                            </div>
                                            
                                            <div className="p-3 flex flex-col gap-2">
                                                {block.summary.changes.map(change => (
                                                    <div key={change.path} className="flex items-center justify-between text-xs group hover:bg-neutral-900/30 p-1 rounded transition-colors">
                                                        <div className="flex items-center gap-2 overflow-hidden flex-1">
                                                           {change.status === 'created' ? (
                                                               <div className="px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-green-900/20 text-green-400 border border-green-900/30 flex items-center gap-1">
                                                                 <FilePlus className="w-3 h-3"/> NEW
                                                               </div>
                                                           ) : (
                                                               <div className="px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-blue-900/20 text-blue-400 border border-blue-900/30 flex items-center gap-1">
                                                                 <FileEdit className="w-3 h-3"/> MOD
                                                               </div>
                                                           )}
                                                           <span className="text-neutral-300 font-mono truncate" title={change.path}>{change.path}</span>
                                                        </div>
                                                        <div className="flex items-center gap-3 font-mono flex-shrink-0 bg-neutral-900/50 px-2 py-0.5 rounded text-[10px]">
                                                            <span className="text-green-500">+{change.added}</span>
                                                            <span className="text-neutral-700">|</span>
                                                            <span className="text-red-500">-{change.removed}</span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                            
                                            <div className="bg-neutral-900/30 px-3 py-1.5 border-t border-bolt-border flex justify-end">
                                                 <button 
                                                    className="flex items-center gap-1.5 text-[10px] text-neutral-400 hover:text-white transition-colors bg-neutral-800 hover:bg-neutral-700 px-2 py-1 rounded"
                                                    onClick={() => { const cp = checkpoints.find(c => c.id === block.summary.checkpointId); if(cp) restoreCheckpoint(cp); }}
                                                 >
                                                     <RotateCcw className="w-3 h-3" /> Restore to here
                                                 </button>
                                            </div>
                                        </div>
                                    )
                                } else {
                                    // Text Block
                                    if (!block.content) return null;
                                    return <MarkdownRenderer key={idx} content={block.content} />;
                                }
                            })}
                            
                            {/* Visual Thinking Indicator */}
                            {(isProcessing || isCapturing) && msg.id === messages[messages.length - 1].id && (
                                <div className="flex items-center gap-2 text-xs text-neutral-500 mt-2 animate-pulse pl-1">
                                    <div className="w-1.5 h-1.5 bg-bolt-accent rounded-full" />
                                    <span>{isCapturing ? 'Processing Screenshot...' : 'Thinking...'}</span>
                                </div>
                            )}
                        </div>
                    ) : (
                         msg.role === MessageRole.USER ? msg.content : <MarkdownRenderer content={msg.content} />
                    )}
                    
                  </div>
               )}
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="p-4 border-t border-bolt-border bg-bolt-dark relative">
          
          <input 
            type="file" 
            ref={fileInputRef} 
            className="hidden" 
            accept="image/*"
            onChange={handleFileUpload} 
          />

          {/* Pending Attachments */}
          {pendingAttachments.length > 0 && (
              <div className="flex gap-2 mb-2 overflow-x-auto">
                  {pendingAttachments.map((att, idx) => (
                      <div key={idx} className="relative group">
                          <div className="w-12 h-12 bg-neutral-800 rounded border border-neutral-700 flex items-center justify-center overflow-hidden">
                              <img src={`data:${att.mimeType};base64,${att.data}`} alt="attachment" className="w-full h-full object-cover" />
                          </div>
                          <button 
                            onClick={() => removeAttachment(idx)}
                            className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 hover:bg-red-600"
                          >
                              <X className="w-2 h-2" />
                          </button>
                      </div>
                  ))}
              </div>
          )}

          {/* Tools Menu Popover */}
          {isToolsOpen && (
            <div className="absolute bottom-full left-4 mb-2 bg-bolt-gray border border-bolt-border rounded-lg shadow-xl p-2 w-60 flex flex-col gap-1 z-20">
               <div className="px-2 py-1 text-xs text-neutral-500 font-medium uppercase">Tools & Modes</div>
               
               {/* Think Mode (Purple) */}
               <button 
                onClick={() => setIsThinkMode(!isThinkMode)}
                className={`flex items-center justify-between px-3 py-2 text-xs rounded hover:bg-neutral-700 ${isThinkMode ? 'text-purple-400' : 'text-neutral-300'}`}
               >
                 <span>Think Mode (Pro)</span>
                 <div className={`w-8 h-4 rounded-full relative transition-colors ${isThinkMode ? 'bg-purple-500' : 'bg-neutral-600'}`}>
                    <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all`} style={{ left: isThinkMode ? '18px' : '2px'}}/>
                 </div>
               </button>
               
               <div className="h-px bg-bolt-border my-1" />

               {/* Google Search (Blue) */}
               <button 
                onClick={() => setIsGoogleSearch(!isGoogleSearch)}
                className={`flex items-center justify-between px-3 py-2 text-xs rounded hover:bg-neutral-700 ${isGoogleSearch ? 'text-blue-400' : 'text-neutral-300'}`}
               >
                 <span className="flex items-center gap-2"><Globe className="w-3 h-3"/> Google Search</span>
                 <div className={`w-8 h-4 rounded-full relative transition-colors ${isGoogleSearch ? 'bg-blue-500' : 'bg-neutral-600'}`}>
                    <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all`} style={{ left: isGoogleSearch ? '18px' : '2px'}}/>
                 </div>
               </button>
            </div>
          )}

          {/* Watch Button */}
          <div className="absolute right-4 top-[-40px] flex gap-2">
              <button
                onClick={() => setIsWatchMode(!isWatchMode)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                    isWatchMode 
                    ? 'bg-green-900/30 border-green-700 text-green-400' 
                    : 'bg-bolt-gray border-bolt-border text-neutral-400 hover:text-white'
                }`}
              >
                  <Eye className="w-3 h-3" />
                  {isWatchMode ? 'Watching' : 'Watch'}
              </button>
          </div>

          <div className="relative bg-neutral-900 border border-bolt-border rounded-xl shadow-sm focus-within:ring-1 focus-within:ring-bolt-accent transition-all">
             <textarea 
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if(e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); }}}
                placeholder="Ask SpieM to build something..."
                className="w-full bg-transparent text-white text-sm px-4 py-3 min-h-[50px] max-h-[150px] outline-none resize-none placeholder-neutral-500"
             />
             <div className="flex items-center justify-between px-2 pb-2">
                <div className="flex items-center gap-1">
                   <button 
                    onClick={() => setIsToolsOpen(!isToolsOpen)}
                    className={`p-2 rounded-lg hover:bg-neutral-800 transition-colors ${isToolsOpen || isThinkMode ? 'text-bolt-accent' : 'text-neutral-500'}`}
                   >
                     <Wrench className="w-4 h-4" />
                   </button>
                   <button 
                    onClick={() => fileInputRef.current?.click()}
                    className="p-2 text-neutral-500 hover:bg-neutral-800 rounded-lg transition-colors"
                   >
                     <Paperclip className="w-4 h-4" />
                   </button>
                </div>
                <div className="flex items-center gap-2">
                   <button 
                    onClick={handleMicClick} 
                    className={`p-2 rounded-lg transition-colors ${isMicListening ? 'bg-red-500/20 text-red-500 animate-pulse' : 'text-neutral-500 hover:text-white hover:bg-neutral-800'}`}
                   >
                      {isMicListening ? <StopCircle className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                   </button>
                   
                   {isProcessing || isCapturing ? (
                       <button 
                        onClick={handleStop}
                        className="p-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors"
                       >
                          <StopCircle className="w-4 h-4" />
                       </button>
                   ) : (
                       <button 
                        onClick={handleSendMessage}
                        disabled={!input.trim() && pendingAttachments.length === 0}
                        className="p-2 bg-bolt-accent text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                       >
                          <Send className="w-4 h-4" />
                       </button>
                   )}
                </div>
             </div>
          </div>
        </div>
      </aside>

      {/* RIGHT COLUMN: Workspace */}
      <main className="flex-1 flex flex-col min-w-0 bg-[#0A0A0A]">
        
        {/* Top Navigation Bar */}
        <div className="h-12 border-b border-bolt-border flex items-center justify-between px-4 bg-bolt-dark">
           <div className="flex items-center gap-1 bg-neutral-900 p-1 rounded-lg border border-bolt-border">
              <button 
                onClick={() => setActiveTab(TabOption.PREVIEW)}
                className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-xs font-medium transition-all ${
                    activeTab === TabOption.PREVIEW ? 'bg-neutral-800 text-white shadow-sm' : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <Play className="w-3 h-3" /> Preview
              </button>
              <button 
                onClick={() => setActiveTab(TabOption.CODE)}
                className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-xs font-medium transition-all ${
                    activeTab === TabOption.CODE ? 'bg-neutral-800 text-white shadow-sm' : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <Code className="w-3 h-3" /> Code
              </button>
           </div>

           {/* Checkpoint Dropdown / Restore */}
           <div className="flex items-center gap-4">
               {checkpoints.length > 0 && (
                   <div className="relative group">
                       <button className="text-xs text-neutral-400 hover:text-white flex items-center gap-1">
                           <Save className="w-3 h-3" /> {checkpoints.length} Checkpoints
                       </button>
                       <div className="absolute right-0 top-full mt-2 w-64 bg-bolt-gray border border-bolt-border rounded-lg shadow-xl hidden group-hover:block z-50">
                           {checkpoints.map(cp => (
                               <div key={cp.id} onClick={() => restoreCheckpoint(cp)} className="p-2 hover:bg-neutral-800 cursor-pointer border-b border-neutral-800/50 last:border-0">
                                   <div className="text-xs text-white">{cp.description}</div>
                                   <div className="text-[10px] text-neutral-500">{new Date(cp.timestamp).toLocaleTimeString()}</div>
                               </div>
                           ))}
                       </div>
                   </div>
               )}
               
               {activeTab === TabOption.CODE && (
                   <div className="flex items-center gap-2">
                      <span className="text-xs text-neutral-500">{selectedFile}</span>
                      <button 
                        onClick={() => setIsDiffMode(!isDiffMode)}
                        className={`px-3 py-1 rounded text-xs border ${isDiffMode ? 'bg-green-900/30 border-green-800 text-green-400' : 'border-neutral-700 text-neutral-400 hover:text-white'}`}
                      >
                        {isDiffMode ? 'Diff Active' : 'View Diff'}
                      </button>
                   </div>
               )}
           </div>
        </div>

        {/* Workspace Content */}
        <div className="flex-1 flex overflow-hidden relative">
          
          {/* Code View */}
          {activeTab === TabOption.CODE && (
            <div className="flex-1 flex w-full">
              <FileExplorer 
                files={files} 
                selectedFile={selectedFile} 
                onSelectFile={setSelectedFile} 
              />
              <div className="flex-1 bg-[#0A0A0A]">
                <CodeEditor 
                  file={selectedFile ? files[selectedFile] : null}
                  isDiffMode={isDiffMode}
                  previousContent={previousFileContent}
                  autoScroll={isWatchMode}
                  onChange={(val) => selectedFile && updateFile(selectedFile, () => val)}
                />
              </div>
            </div>
          )}

          {/* Preview View - Auto refreshes via srcDoc when files change */}
          {activeTab === TabOption.PREVIEW && (
            <div className="flex-1 w-full h-full bg-white relative">
               
               {/* Live Indicators */}
               <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-neutral-900/90 backdrop-blur text-white px-4 py-2 rounded-full text-xs shadow-lg flex items-center gap-3 z-10 border border-neutral-700 pointer-events-none transition-all">
                  <div className={`w-2 h-2 rounded-full ${isProcessing ? 'bg-purple-500 animate-pulse' : isCapturing ? 'bg-blue-500 animate-pulse' : 'bg-green-500'}`} />
                  <span>{isProcessing ? 'AI Testing...' : isCapturing ? 'Capturing...' : 'Live Preview'}</span>
               </div>
               
               {/* AI Cursor Simulation */}
               {cursorPos && (
                   <div 
                        className="absolute w-4 h-4 z-50 pointer-events-none transition-all duration-300 ease-out"
                        style={{ left: cursorPos.x, top: cursorPos.y }}
                   >
                       <div className="relative">
                           <MousePointer2 className="w-6 h-6 text-purple-600 fill-purple-600 stroke-white drop-shadow-md" />
                           <div className="absolute top-4 left-4 bg-purple-600 text-white text-[10px] px-1.5 py-0.5 rounded-full whitespace-nowrap">
                               SpieM
                           </div>
                       </div>
                       <div className="absolute top-0 left-0 w-8 h-8 bg-purple-500/30 rounded-full animate-ping" />
                   </div>
               )}
               
               {/* Screenshot Flash */}
               {isScreenshotFlash && (
                   <div className="absolute inset-0 bg-white z-50 animate-out fade-out duration-300 pointer-events-none" />
               )}

               <iframe 
                ref={iframeRef}
                title="Preview"
                className="w-full h-full border-none"
                srcDoc={getPreviewHtml()}
                sandbox="allow-scripts allow-modals allow-same-origin"
               />
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default App;