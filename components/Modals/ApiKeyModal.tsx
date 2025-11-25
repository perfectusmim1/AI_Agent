import React, { useState, useEffect } from 'react';
import { X, Key, ExternalLink } from 'lucide-react';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentKey: string | null;
  onSave: (key: string) => void;
}

const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose, currentKey, onSave }) => {
  const [key, setKey] = useState('');

  useEffect(() => {
    if (isOpen) {
      setKey(currentKey || '');
    }
  }, [isOpen, currentKey]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-bolt-gray border border-bolt-border rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-semibold text-white flex items-center gap-2">
            <Key className="w-5 h-5 text-bolt-accent" />
            Gemini API Key
          </h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-neutral-400 mb-4">
          SpieM requires a Google Gemini API key to function. Your key is stored locally in your browser and used directly to communicate with Google's APIs.
        </p>

        <div className="mb-4">
          <label className="block text-xs font-medium text-neutral-300 mb-1 uppercase tracking-wider">
            API Key
          </label>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="AIzaSy..."
            className="w-full bg-bolt-dark border border-bolt-border rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-bolt-accent focus:border-transparent outline-none font-mono text-sm"
          />
        </div>

        <div className="flex justify-between items-center mt-6">
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-bolt-accent hover:underline flex items-center gap-1"
          >
            Get a key <ExternalLink className="w-3 h-3" />
          </a>
          <div className="flex gap-2">
            <button
              onClick={() => { setKey(''); onSave(''); onClose(); }}
              className="px-4 py-2 text-sm text-neutral-400 hover:text-white transition-colors"
            >
              Clear
            </button>
            <button
              onClick={() => { onSave(key); onClose(); }}
              className="px-4 py-2 bg-bolt-accent hover:bg-blue-600 text-white rounded-lg text-sm font-medium transition-colors"
            >
              Save Key
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ApiKeyModal;