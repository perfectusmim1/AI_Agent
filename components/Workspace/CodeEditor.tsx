import React, { useRef, useEffect } from 'react';
import { File } from '../../types';

interface CodeEditorProps {
  file: File | null;
  previousContent?: string | null;
  isDiffMode: boolean;
  autoScroll?: boolean;
  onChange: (content: string) => void;
}

const CodeEditor: React.FC<CodeEditorProps> = ({ file, previousContent, isDiffMode, autoScroll, onChange }) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll effect
  useEffect(() => {
    if (autoScroll && textareaRef.current) {
        textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
    }
  }, [file?.content, autoScroll]);

  if (!file) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-neutral-500">
        <p>Select a file to edit</p>
      </div>
    );
  }

  if (isDiffMode && previousContent) {
    // Simple Diff visualization
    const oldLines = previousContent.split('\n');
    const newLines = file.content.split('\n');
    
    // Very naive diff for visual purposes
    const maxLength = Math.max(oldLines.length, newLines.length);
    const renderDiff = () => {
      const rows = [];
      for (let i = 0; i < maxLength; i++) {
        const oldL = oldLines[i] || '';
        const newL = newLines[i] || '';
        if (oldL === newL) {
          rows.push(
            <div key={i} className="flex font-mono text-sm leading-6">
              <div className="w-8 text-neutral-600 text-right pr-2 select-none">{i + 1}</div>
              <div className="text-neutral-300 whitespace-pre">{newL}</div>
            </div>
          );
        } else {
            if (oldL) {
                 rows.push(
                    <div key={`rem-${i}`} className="flex font-mono text-sm leading-6 bg-red-900/20">
                    <div className="w-8 text-red-700 text-right pr-2 select-none">-</div>
                    <div className="text-red-300 whitespace-pre">{oldL}</div>
                    </div>
                );
            }
            if (newL) {
                rows.push(
                    <div key={`add-${i}`} className="flex font-mono text-sm leading-6 bg-green-900/20">
                    <div className="w-8 text-green-700 text-right pr-2 select-none">+</div>
                    <div className="text-green-300 whitespace-pre">{newL}</div>
                    </div>
                );
            }
        }
      }
      return rows;
    };

    return (
        <div className="h-full overflow-auto p-4 bg-[#0A0A0A]">
            {renderDiff()}
        </div>
    )
  }

  return (
    <div className="relative h-full">
      <textarea
        ref={textareaRef}
        className="w-full h-full bg-[#0A0A0A] text-neutral-300 font-mono text-sm p-4 outline-none resize-none leading-6"
        value={file.content}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
      />
      <div className="absolute top-2 right-4 text-xs text-neutral-600 pointer-events-none">
        {file.language.toUpperCase()}
      </div>
    </div>
  );
};

export default CodeEditor;