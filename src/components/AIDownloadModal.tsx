import React, {useState, useEffect, useCallback} from 'react';
import {createPortal} from 'react-dom';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {AI_TOOLS, SKILL_ZIP, detectOs, getTool, installCommand, type AiTool, type Os} from './skillInstall';

interface AIDownloadModalProps {
  onClose: () => void;
}

const OS_TABS: {id: Os; label: string}[] = [
  {id: 'unix', label: 'macOS or Linux'},
  {id: 'windows', label: 'Windows'},
];

export default function AIDownloadModal({
  onClose,
}: AIDownloadModalProps): React.ReactNode {
  const [copied, setCopied] = useState(false);
  const [tool, setTool] = useState<AiTool>('claude');
  const [os, setOs] = useState<Os>(detectOs);
  const zipUrl = useBaseUrl(SKILL_ZIP);
  const {label, folder, command} = getTool(tool);
  const cliCommand = installCommand(tool, os);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(cliCommand);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [cliCommand]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleEsc);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return createPortal(
    <div className="ai-modal-overlay" onClick={onClose}>
      <div className="ai-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ai-modal__header">
          <h2 className="ai-modal__title">Get Started with Rhino</h2>
          <button className="ai-modal__close" onClick={onClose} title="Close">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <p className="ai-modal__desc">
          Choose your AI coding tool. The Rhino skill asks what you are building and which
          stack you want, then installs everything and plans the work with you.
        </p>

        {/* AI Tool Selection */}
        <div className="ai-modal__platforms">
          {AI_TOOLS.map((t) => (
            <button
              key={t.id}
              className={`ai-modal__platform ${tool === t.id ? 'ai-modal__platform--selected' : ''}`}
              onClick={() => { setTool(t.id); setCopied(false); }}>
              <div className="ai-modal__platform-radio">
                {tool === t.id ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <circle cx="8" cy="8" r="7" stroke="#00ffff" strokeWidth="1.5" />
                    <circle cx="8" cy="8" r="4" fill="#00ffff" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <circle cx="8" cy="8" r="7" stroke="#484f58" strokeWidth="1.5" />
                  </svg>
                )}
              </div>
              <div className="ai-modal__platform-info">
                <span className="ai-modal__platform-name">{t.label}</span>
                <span className="ai-modal__platform-desc">Then type {t.command}</span>
              </div>
            </button>
          ))}
        </div>

        <div className="ai-modal__divider">
          <span>download or paste in terminal</span>
        </div>

        {/* Download Button */}
        <a className="ai-modal__download" href={zipUrl} download>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Download rhino.zip
        </a>

        <p className="ai-modal__save-hint">
          Unpack it in <code>~/{folder}</code>
        </p>

        {/* CLI Command */}
        <div className="ai-modal__os-tabs">
          {OS_TABS.map((tab) => (
            <button
              key={tab.id}
              className={`ai-modal__os-tab ${os === tab.id ? 'ai-modal__os-tab--active' : ''}`}
              onClick={() => { setOs(tab.id); setCopied(false); }}>
              {tab.label}
            </button>
          ))}
        </div>

        <div className="ai-modal__cli">
          <code className="ai-modal__cli-code">{cliCommand}</code>
          <button className="ai-modal__cli-copy" onClick={handleCopy}>
            {copied ? 'copied!' : 'copy'}
          </button>
        </div>

        <p className="ai-modal__hint">
          Then open an empty folder in {label} and type {command}
        </p>
      </div>
    </div>,
    document.body,
  );
}
