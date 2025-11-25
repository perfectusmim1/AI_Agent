import React from 'react';

interface MarkdownRendererProps {
  content: string;
}

const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  if (!content) return null;

  const renderText = (text: string) => {
    // Bold: **text**
    const parts = text.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={index} className="text-white font-semibold">{part.slice(2, -2)}</strong>;
      }
      return part;
    });
  };

  // Simple splitting, preserving newlines mostly
  const lines = content.split('\n');
  
  return (
    <div className="text-sm leading-relaxed text-neutral-300">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        
        if (trimmed.startsWith('# ')) {
            return <h1 key={idx} className="text-lg font-bold text-white mt-3 mb-1">{renderText(trimmed.slice(2))}</h1>
        }
        if (trimmed.startsWith('## ')) {
            return <h2 key={idx} className="text-md font-bold text-white mt-3 mb-1">{renderText(trimmed.slice(3))}</h2>
        }
        if (trimmed.startsWith('### ')) {
            return <h3 key={idx} className="text-sm font-bold text-white mt-2 mb-1">{renderText(trimmed.slice(4))}</h3>
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
            return (
                <div key={idx} className="flex gap-2 ml-2 my-1">
                    <span className="text-bolt-accent">•</span>
                    <span>{renderText(trimmed.slice(2))}</span>
                </div>
            )
        }
        if (trimmed === '') return <div key={idx} className="h-2"></div>;

        return <div key={idx} className="min-h-[1.2em]">{renderText(line)}</div>;
      })}
    </div>
  );
};

export default MarkdownRenderer;