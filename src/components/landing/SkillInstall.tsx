import React, {useEffect, useState} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {AI_TOOLS, SKILL_ZIP, detectOs, getTool, installCommand, type AiTool, type Os} from '../skillInstall';
import {CopyButton, Tabs} from './Primitives';

function Step({n, title, children}: {n: number; title: string; children?: React.ReactNode}) {
  return (
    <li className="ag-step">
      <span className="ag-step-n" aria-hidden="true">
        {n}
      </span>
      <div className="ag-step-body">
        <div className="ag-step-title">{title}</div>
        {children}
      </div>
    </li>
  );
}

export function SkillInstall() {
  const [tool, setTool] = useState<AiTool>('claude');
  const [os, setOs] = useState<Os>('unix');
  useEffect(() => setOs(detectOs()), []);

  const zipUrl = useBaseUrl(SKILL_ZIP);
  const {label, folder, command} = getTool(tool);
  const install = installCommand(tool, os);
  const otherOs: Os = os === 'windows' ? 'unix' : 'windows';

  return (
    <ol className="ag-steps" id="install">
      <Step n={1} title="Get the Rhino skill">
        <Tabs tabs={AI_TOOLS} value={tool} onChange={(id) => setTool(id as AiTool)} />
        <div className="ag-install">
          <code>{install}</code>
          <CopyButton text={install} />
        </div>
        <p className="ag-step-note">
          {os === 'windows' ? 'Paste it in PowerShell' : 'Paste it in your terminal'}, or{' '}
          <button type="button" className="ag-link" onClick={() => setOs(otherOs)}>
            use {otherOs === 'windows' ? 'Windows' : 'macOS or Linux'}
          </button>
          . You can also{' '}
          <a className="ag-link" href={zipUrl} download>
            download the zip
          </a>{' '}
          and unpack it in <code>~/{folder}</code>.
        </p>
      </Step>
      <Step n={2} title={`Open an empty folder in ${label}`} />
      <Step n={3} title="Start your app">
        <div className="ag-install">
          <code>{command}</code>
          <CopyButton text={command} />
        </div>
        <p className="ag-step-note">
          It asks what you are building and which stack you want, then installs everything and
          plans the work with you.
        </p>
      </Step>
    </ol>
  );
}
