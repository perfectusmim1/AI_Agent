import React from 'react';
import { File } from '../../types';
import { File as FileIcon, FileCode, FileJson, FileType, Search, Hash } from 'lucide-react';

interface FileExplorerProps {
  files: Record<string, File>;
  selectedFile: string | null;
  onSelectFile: (path: string) => void;
}

const FileExplorer: React.FC<FileExplorerProps> = ({ files, selectedFile, onSelectFile }) => {
  const getIcon = (name: string) => {
    if (name.endsWith('.html')) return <FileCode className="w-4 h-4 text-orange-500" />;
    if (name.endsWith('.css')) return <Hash className="w-4 h-4 text-blue-400" />;
    if (name.endsWith('.js')) return <FileType className="w-4 h-4 text-yellow-400" />;
    if (name.endsWith('.json')) return <FileJson className="w-4 h-4 text-neutral-400" />;
    return <FileIcon className="w-4 h-4 text-neutral-500" />;
  };

  const sortedFiles = Object.keys(files).sort((a, b) => {
      // Prioritize standard stack files
      const priority = ['index.html', 'style.css', 'script.js'];
      const idxA = priority.indexOf(a);
      const idxB = priority.indexOf(b);
      
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
  });

  return (
    <div className="h-full bg-bolt-gray border-r border-bolt-border flex flex-col w-64">
      <div className="p-3 border-b border-bolt-border">
        <h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wider mb-2">Explorer</h3>
        <div className="relative">
             <Search className="absolute left-2 top-1.5 w-3 h-3 text-neutral-500" />
             <input 
                type="text" 
                placeholder="Search..." 
                className="w-full bg-bolt-dark border border-bolt-border rounded px-7 py-1 text-xs text-white focus:outline-none focus:border-bolt-accent"
             />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto py-2">
        {sortedFiles.map((path) => (
          <div
            key={path}
            onClick={() => onSelectFile(path)}
            className={`flex items-center gap-2 px-4 py-1.5 cursor-pointer text-sm transition-colors ${
              selectedFile === path ? 'bg-bolt-accent/10 text-bolt-accent' : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            {getIcon(path)}
            <span className="truncate">{path}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default FileExplorer;