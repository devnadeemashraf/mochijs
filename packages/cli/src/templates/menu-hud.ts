/**
 * Shared Menu HUD source generator injected into interactive game templates
 * (`grid-4dir` and `8dir`). Provides live Play/Pause, Mute/Unmute, and Signal status.
 */
export function renderMenuHudSource(): string {
  return `import {
  Hud,
  type MochiElement,
  type ReadonlySignal,
  useAudio,
  useEffect,
  useEngine,
  useState,
} from 'mochijs';

export interface MenuHudProps {
  readonly title: string;
  readonly modeBadge: string;
  readonly controlsHint: string;
  readonly statusSignal?: ReadonlySignal<string>;
}

const buttonStyle = (active: boolean, accent: string): Record<string, string> => ({
  pointerEvents: 'auto',
  cursor: 'pointer',
  padding: '6px 12px',
  borderRadius: '8px',
  border: \`1px solid \${active ? accent : 'rgba(148, 163, 184, 0.35)'}\`,
  background: active ? accent : 'rgba(15, 23, 42, 0.85)',
  color: active ? '#0b1020' : '#f8fafc',
  fontSize: '12px',
  fontWeight: '700',
  letterSpacing: '0.02em',
});

export function MenuHud({
  title,
  modeBadge,
  controlsHint,
  statusSignal,
}: MenuHudProps): MochiElement {
  const engine = useEngine();
  const audio = useAudio();
  const [paused, setPaused] = useState<boolean>(() => !engine.isRunning());
  const [muted, setMuted] = useState<boolean>(() => audio.isMuted());

  useEffect(() => {
    const offStatus = engine.subscribeStatus((running) => setPaused(!running));
    const offAudio = audio.subscribe((state) => setMuted(state.muted));
    return () => {
      offStatus();
      offAudio();
    };
  }, [engine, audio]);

  const blurControl = (event: MouseEvent): void => {
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.blur();
    }
  };

  return (
    <Hud>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '12px 16px',
          pointerEvents: 'none',
          fontFamily: 'Inter, system-ui, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '8px 12px',
            borderRadius: '10px',
            background: 'rgba(15, 23, 42, 0.78)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            color: '#f8fafc',
            pointerEvents: 'auto',
          }}
        >
          <span
            style={{
              padding: '2px 8px',
              borderRadius: '999px',
              background: 'rgba(244, 114, 182, 0.18)',
              border: '1px solid rgba(244, 114, 182, 0.45)',
              color: '#f472b6',
              fontSize: '11px',
              fontWeight: '700',
            }}
          >
            {modeBadge}
          </span>
          <strong style={{ fontSize: '13px' }}>{title}</strong>
          <span style={{ color: '#94a3b8', fontSize: '12px' }}>{controlsHint}</span>
          {statusSignal !== undefined ? (
            <span
              data-mochi-hud="status"
              style={{
                paddingLeft: '8px',
                borderLeft: '1px solid rgba(148, 163, 184, 0.25)',
                color: '#38bdf8',
                fontSize: '12px',
                fontFamily: 'ui-monospace, monospace',
              }}
            >
              {statusSignal}
            </span>
          ) : null}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px',
            borderRadius: '10px',
            background: 'rgba(15, 23, 42, 0.78)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            pointerEvents: 'auto',
          }}
        >
          <button
            data-mochi-control="play-pause"
            aria-label={paused ? 'Play game' : 'Pause game'}
            style={buttonStyle(paused, '#38bdf8')}
            onClick={(event) => {
              blurControl(event);
              if (paused) {
                engine.resume();
              } else {
                engine.pause();
              }
            }}
          >
            {paused ? 'Play' : 'Pause'}
          </button>

          <button
            data-mochi-control="mute-toggle"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            style={buttonStyle(muted, '#fbbf24')}
            onClick={(event) => {
              blurControl(event);
              audio.setMuted(!muted);
            }}
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>
        </div>
      </div>

      {paused ? (
        <div
          data-mochi-hud="paused-banner"
          style={{
            position: 'fixed',
            inset: '0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              padding: '12px 22px',
              borderRadius: '12px',
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid rgba(56, 189, 248, 0.5)',
              color: '#f8fafc',
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '14px',
              fontWeight: '700',
              letterSpacing: '0.06em',
            }}
          >
            PAUSED — Press Play to Resume
          </div>
        </div>
      ) : null}
    </Hud>
  );
}
`;
}
