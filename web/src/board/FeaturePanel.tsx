import { MessageSquare, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/ApiError';
import { getFeaturePanel } from '@/api/getFeaturePanel';
import { startFeature } from '@/api/startFeature';
import type { FeaturePanelView } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { daysText } from '@/lib/daysText';
import { shortDate } from '@/lib/shortDate';
import { StatePanel } from '@/shell/StatePanel';
import { AboutSection } from './AboutSection';
import { PanelSection } from './PanelSection';
import { PilotSection } from './PilotSection';
import { PostsSection } from './PostsSection';
import { QaSection } from './QaSection';
import { shownIdOf } from './shownIdOf';
import { StageChip } from './StageChip';
import { StageTimeline } from './StageTimeline';
import { WorkSection } from './WorkSection';

const NOTE = 'bg-secondary mx-7 mt-6 rounded-md px-3 py-2';

export function FeaturePanel({ featureKey, onClose }: { featureKey: string; onClose: () => void }) {
  const [view, setView] = useState<FeaturePanelView | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [starting, setStarting] = useState(false);
  const [chatProblem, setChatProblem] = useState<string | null>(null);
  const close = useRef<HTMLButtonElement>(null);

  // Focus moves into the panel; on close it goes back to the card that opened it, if any.
  useEffect(() => {
    const opener = document.activeElement;
    close.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The New idea dialog prevents its Escape, so it closes only that dialog.
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let live = true;
    setView(null);
    setFailed(null);
    getFeaturePanel(featureKey).then(
      (v) => live && setView(v),
      (e) => live && setFailed(e),
    );
    return () => {
      live = false;
    };
  }, [featureKey, reload]);

  // a feature with no folder gets one first, so the agent in the chat sees the idea
  const openChat = async (key: string) => {
    setStarting(true);
    setChatProblem(null);
    try {
      const started = await startFeature(key);
      if (started.chatUrl) window.open(started.chatUrl, '_blank', 'noopener,noreferrer');
      setReload((n) => n + 1);
    } catch (e) {
      setChatProblem((e instanceof ApiError && e.message) || 'Could not make the flow folder. Try again.');
    } finally {
      setStarting(false);
    }
  };

  const c = view?.card;
  const id = c && shownIdOf(c);
  const title = c ? (id ? `${id} ${c.name}` : c.name) : featureKey;
  const fileMeta = (f: string) => {
    const row = view?.stages.find((s) => s.file === f);
    return row ? [row.by, shortDate(row.date)].filter(Boolean).join(', ') : '';
  };
  return (
    <aside
      role="dialog"
      aria-label={title}
      className="bg-background fixed inset-y-0 right-0 z-40 flex w-full max-w-[600px] flex-col overflow-y-auto border-l text-sm shadow-[-16px_0_40px_rgba(0,0,0,0.06)]"
    >
      <div className="flex flex-col gap-3.5 border-b px-7 pt-6 pb-5">
        <div className="flex items-center gap-2">
          {id && <span className="text-muted-foreground font-mono text-xs">{id}</span>}
          {c && <StageChip stage={c.stage} />}
          <Button ref={close} variant="ghost" size="icon" className="ml-auto" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
        <h2 className="text-2xl leading-tight font-semibold tracking-[-0.01em] wrap-anywhere">{c?.name ?? featureKey}</h2>
        {c && (
          <>
            <div className="text-muted-foreground flex flex-wrap gap-x-4.5 gap-y-1 text-[13px]">
              <span>Owner <b className="text-foreground font-medium">{c.owner?.name ?? 'No owner'}</b></span>
              <span>{`In ${c.stage} for `}<b className="text-foreground font-medium">{daysText(c.days)}</b></span>
            </div>
            <div className="flex flex-wrap gap-2">
              {view.chatUrl && (view.folder ? (
                <Button asChild>
                  <a href={view.chatUrl} target="_blank" rel="noopener noreferrer"><MessageSquare aria-hidden="true" />Open in Jitera chat</a>
                </Button>
              ) : (
                <Button loading={starting} onClick={() => openChat(c.key)}><MessageSquare aria-hidden="true" />Open in Jitera chat</Button>
              ))}
              <Button asChild variant="outline">
                <a href={view.linearUrl} target="_blank" rel="noopener noreferrer">Open in Linear</a>
              </Button>
            </div>
          </>
        )}
      </div>
      {failed ? (
        <div className="p-7"><StatePanel error={failed} /></div>
      ) : !view || !c ? (
        <p className="text-muted-foreground p-7">Loading...</p>
      ) : (
        <>
          {view.notice && <p className={NOTE}>{view.notice}</p>}
          {chatProblem && <p role="alert" className={NOTE}>{chatProblem}</p>}
          {c.notStarted && <p className={NOTE}>Not started in jflow</p>}
          {view.about && (
            <>
              <AboutSection summary={view.about.summary} content={view.about.content} />
              <PostsSection title="Updates" posts={view.about.updates} />
              <PostsSection title="Comments" posts={view.about.comments} />
            </>
          )}
          {view.gate && (
            <PanelSection title="Open gate">
              <p>{`${view.gate.from} -> ${view.gate.to}, waiting for ${view.gate.missing.join(', ')}`}</p>
              <Button asChild variant="primary" className="self-start">
                <a href={view.gate.url}>Open the gate</a>
              </Button>
            </PanelSection>
          )}
          {view.checks.length > 0 && <QaSection checks={view.checks} pilot={c.pilot} />}
          {view.stages.length > 0 && (
            <PanelSection title="Stages">
              <StageTimeline stages={view.stages} />
            </PanelSection>
          )}
          {view.files.length > 0 && (
            <PanelSection title="Documents">
              <ul className="flex flex-col text-[13px]">
                {view.files.map((f) => (
                  <li key={f} className="flex min-h-8 items-center justify-between gap-3">
                    <span className="wrap-anywhere">{f}</span>
                    <span className="text-muted-foreground">{fileMeta(f)}</span>
                  </li>
                ))}
              </ul>
            </PanelSection>
          )}
          {c.build.length > 0 && <WorkSection build={c.build} />}
          {(c.pilot || c.pilotMismatch) && <PilotSection card={c} />}
          {view.log.length > 0 && (
            <PanelSection title="Log">
              <ul className="text-muted-foreground flex flex-col gap-1.5 font-mono text-xs">
                {view.log.map((l, i) => (
                  <li key={i} className="whitespace-pre-wrap wrap-anywhere">{[shortDate(l.date), l.stage, l.who, l.text].filter(Boolean).join('  ')}</li>
                ))}
              </ul>
            </PanelSection>
          )}
        </>
      )}
    </aside>
  );
}
