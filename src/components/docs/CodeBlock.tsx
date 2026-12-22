import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  code: string;
  language: string;
  title?: string;
}

function highlightLine(line: string, language: string) {
  const trimmed = line.trimStart();

  // Comentários seguros
  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('<!--')
  ) {
    return <span className="text-[#6E7C96]">{line}</span>;
  }

  // Realce leve e seguro para JSON
  if (language === 'json') {
    const keyMatch = line.match(/^(\s*)("[^"]+")(\s*:\s*)(.*)$/);
    if (keyMatch) {
      const [, indent, key, colon, value] = keyMatch;
      const isStringVal = value.startsWith('"');
      const isNumOrBool = /^(true|false|null|-?\d)/.test(value);
      return (
        <>
          <span>{indent}</span>
          <span className="text-[#8EB0FF]">{key}</span>
          <span className="text-[#94A0B8]">{colon}</span>
          <span
            className={
              isStringVal
                ? 'text-[#86EFAC]'
                : isNumOrBool
                  ? 'text-[#FCD34D]'
                  : 'text-[#DCE3F0]'
            }
          >
            {value}
          </span>
        </>
      );
    }
  }

  // Realce de URLs e métodos HTTP em comandos cURL / HTTP
  if (language === 'bash' || language === 'http' || language === 'powershell') {
    const tokens = line.split(/(\s+)/);
    return tokens.map((tok, i) => {
      if (/^(GET|POST|DELETE|PUT|PATCH|curl|Invoke-WebRequest)$/.test(tok)) {
        return (
          <span key={i} className="text-[#7AA0FF] font-semibold">
            {tok}
          </span>
        );
      }
      if (/^https?:\/\//.test(tok.replace(/^["']|["']$/g, ''))) {
        return (
          <span key={i} className="text-[#86EFAC]">
            {tok}
          </span>
        );
      }
      if (/^--?[a-zA-Z-]+$/.test(tok)) {
        return (
          <span key={i} className="text-[#FCD34D]">
            {tok}
          </span>
        );
      }
      return <span key={i}>{tok}</span>;
    });
  }

  // Realce de palavras-chave comuns para JS / TS / Python / PHP / HTML
  const kwPattern =
    /\b(const|let|var|async|await|function|return|import|from|export|default|if|else|try|catch|new|def|with|as|open|echo|fetch|response|true|false|null)\b/g;
  const parts: Array<{ text: string; isKeyword: boolean }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = kwPattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: line.slice(lastIndex, match.index), isKeyword: false });
    }
    parts.push({ text: match[0], isKeyword: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < line.length) {
    parts.push({ text: line.slice(lastIndex), isKeyword: false });
  }

  return parts.map((part, idx) =>
    part.isKeyword ? (
      <span key={idx} className="text-[#93B4FF]">
        {part.text}
      </span>
    ) : (
      <span key={idx}>{part.text}</span>
    )
  );
}

export function CodeBlock({ code, language, title }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignora erro de permissão de clipboard
    }
  };

  const lines = code.split('\n');

  return (
    <div className="rounded-xl border border-[#222836] bg-[#0D1017] overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#1D2230] bg-[#111520]">
        <div className="flex items-center gap-2 text-xs text-[#8B97AE] min-w-0">
          {title && <span className="font-medium text-[#DCE3F0] truncate">{title}</span>}
          {title && <span aria-hidden="true">·</span>}
          <span className="font-mono text-[11px] text-[#738099]">{language}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-[#94A0B8] hover:text-white hover:bg-[#1C2232] transition-colors shrink-0"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#22C55E]" />
              <span>Copiado</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-xs leading-6 font-mono text-[#D5DDF0]">
        <code>
          {lines.map((line, idx) => (
            <div key={idx} className="min-h-[1.5rem]">
              {highlightLine(line, language)}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}
