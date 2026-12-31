import { useState } from 'react';
import { ArrowUp, X, Wand2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface EditInputProps {
  originalPrompt: string;
  onSubmit: (prompt: string) => void;
  onCancel: () => void;
}

export function EditInput({ originalPrompt, onSubmit, onCancel }: EditInputProps) {
  const [prompt, setPrompt] = useState('');

  const handleSubmit = () => {
    if (!prompt.trim()) return;
    onSubmit(prompt.trim());
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="mx-1 my-2 rounded-[14px] bg-white/[0.05] p-4 shadow-card ring-1 ring-white/10"
    >
      <div className="mb-3 flex min-w-0 items-center gap-2">
        <Wand2 className="h-4 w-4 shrink-0 text-[#FA586A]" strokeWidth={2} />
        <span className="type-title-3-emphasized shrink-0 text-white">Edit previous design</span>
        <span className="min-w-0 flex-1 truncate type-footnote text-white/40">
          Original: {originalPrompt}
        </span>
      </div>
      <textarea
        className="field-inset w-full resize-none py-2 text-[13px] leading-[18px]"
        rows={2}
        placeholder="Describe what you want to change..."
        value={prompt}
        onChange={e => setPrompt(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit(); } }}
        autoFocus
      />
      <div className="mt-3 flex items-center justify-end gap-1.5">
        <button
          onClick={onCancel}
          className="btn-ghost h-8 rounded-full px-3"
        >
          <X className="h-3.5 w-3.5" /> Cancel
        </button>
        <button
          onClick={handleSubmit}
          disabled={!prompt.trim()}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-full px-4 type-body-emphasized transition-opacity duration-150',
            prompt.trim()
              ? 'bg-[#FA586A] text-white hover:bg-[#FF5F7A]'
              : 'cursor-not-allowed bg-white/[0.10] text-white/40'
          )}
        >
          <ArrowUp className="h-3.5 w-3.5" strokeWidth={2.2} /> Update
        </button>
      </div>
    </motion.div>
  );
}
