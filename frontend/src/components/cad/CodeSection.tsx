import { Download } from 'lucide-react';
import CodeBlock from '@/components/ui/code-block';

interface CodeSectionProps {
  code: string;
}

export function CodeSection({ code }: CodeSectionProps) {
  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'model.py';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="px-4 pb-4">
      <CodeBlock
        variant="Code"
        language="python"
        lines={code.split('\n')}
        filename="model.py"
        actions={
          <button
            type="button"
            aria-label="Download code"
            onClick={handleDownload}
            className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-white/60 transition-colors duration-150 hover:bg-[#FA586A]/[0.12] hover:text-[#FA586A]"
          >
            <Download className="h-3 w-3" />
            Download
          </button>
        }
      />
    </div>
  );
}
