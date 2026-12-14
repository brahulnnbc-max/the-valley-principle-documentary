import React from "react";
import { RotateCcw } from "lucide-react";
import { DEFAULT_SCRIPT, DocumentaryScript } from "../simulation/documentaryTimeline";

interface ScriptEditorPanelProps {
  script: DocumentaryScript;
  onChange: (next: DocumentaryScript) => void;
}

export const ScriptEditorPanel: React.FC<ScriptEditorPanelProps> = ({ script, onChange }) => {
  const updateField = (key: keyof DocumentaryScript, value: string) => {
    onChange({ ...script, [key]: value });
  };

  return (
    <section id="customize" className="border-t border-white/10 py-16 bg-[#070707]">
      <div className="max-w-[1440px] mx-auto px-6 lg:px-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-mono tracking-widest text-[#DC2626] mb-2">
              FILMMAKER TITLE STUDIO
            </p>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-white">
              Customize Documentary Titles
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onChange(DEFAULT_SCRIPT)}
            className="inline-flex items-center gap-2 px-4 py-2 border border-white/20 text-xs font-mono text-white/80 hover:text-white hover:border-white/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default Copy
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="space-y-2">
            <label className="block text-xs font-mono text-white/60">OPENING TITLE</label>
            <input
              type="text"
              value={script.filmTitle}
              onChange={(e) => updateField("filmTitle", e.target.value)}
              className="w-full bg-[#0D0D0D] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          <div className="space-y-2 md:col-span-1 lg:col-span-2">
            <label className="block text-xs font-mono text-white/60">OPENING SUBTITLE</label>
            <input
              type="text"
              value={script.filmSubtitle}
              onChange={(e) => updateField("filmSubtitle", e.target.value)}
              className="w-full bg-[#0D0D0D] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-mono text-white/60">SPHERE 1 TRACK LABEL</label>
            <input
              type="text"
              value={script.linearLabel}
              onChange={(e) => updateField("linearLabel", e.target.value)}
              className="w-full bg-[#0D0D0D] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-mono text-white/60">SPHERE 2 TRACK LABEL</label>
            <input
              type="text"
              value={script.valleyLabel}
              onChange={(e) => updateField("valleyLabel", e.target.value)}
              className="w-full bg-[#0D0D0D] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-mono text-white/60">CLOSING MANIFESTO HEADLINE</label>
            <input
              type="text"
              value={script.closingHeadline}
              onChange={(e) => updateField("closingHeadline", e.target.value)}
              className="w-full bg-[#0D0D0D] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-[#DC2626]"
            />
          </div>

          <div className="space-y-2 md:col-span-2 lg:col-span-3">
            <label className="block text-xs font-mono text-white/60">CLOSING MANIFESTO SUBLINE</label>
            <input
              type="text"
              value={script.closingSubline}
              onChange={(e) => updateField("closingSubline", e.target.value)}
              className="w-full bg-[#0D0D0D] border border-white/15 px-3.5 py-2.5 text-sm font-serif-editorial text-lg text-white focus:outline-none focus:border-[#DC2626]"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
