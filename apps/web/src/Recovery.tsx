import React from 'react';
import type { useReplay } from './replay';
type Replay = ReturnType<typeof useReplay>;

export function Recovery({ replay }: { replay: Replay }) {
  const { recording: run, frame, clock, finished, seek } = replay;
  if (!run || !frame) return null;
  const start = run.frames[0].ts;
  const end = run.frames[run.frames.length - 1].ts;
  const elapsed = (clock - run.faultStartedAt) / 1000;
  const left = Math.max(0, run.recoverySeconds - elapsed);
  const payment = frame.services.find((s) => s.name === 'payment');
  const catalog = frame.services.find((s) => s.name === 'catalog');
  const copies = (s: typeof payment) =>
    s?.ready == null || s.desired == null ? '' : s.ready + '/' + s.desired + ' ready';
  const restored = left === 0;
  const phase = restored ? 3 : elapsed < 0 ? 0 : clock < replay.clearedAt ? 1 : 2;
  const labels = ['Before test', 'Fault active', 'Recovering', 'Recovered'];
  const faultText = {
    KILL_PAYMENT:
      payment?.ready === 0
        ? 'Payment is offline. Orders can wait in the queue while Kubernetes replaces the missing copies.'
        : 'Kubernetes is checking the replacement payment instances.',
    ADD_CATALOG_LATENCY:
      'Product requests take an extra 300–500 ms. Watch the blue response time line.',
    SLOW_DATABASE:
      'Catalog and payment queries each take an extra 250 ms. Watch how long requests take.',
    SPIKE_TRAFFIC:
      'The test sends five times the usual traffic. Watch requests per second and the catalog copies.',
  };
  const detail =
    phase === 0
      ? 'Watch the graph as the test starts. Playback stops at the end.'
      : phase === 1
        ? faultText[run.type]
        : phase === 2
          ? (run.type === 'KILL_PAYMENT'
              ? 'Payment instances are back. '
              : run.type === 'SPIKE_TRAFFIC'
                ? 'The traffic spike ended. '
                : 'The extra delay ended. ') + 'Checking that response times and errors stay low.'
          : '10 healthy checks in a row · All copies ready · Gateway p95 below 250 ms · Errors below 2%';
  return (
    <section className="run-status" aria-label="Recorded recovery" data-phase={phase}>
      <div className="milestones">
        {labels.map((label, i) => (
          <span key={label} aria-current={phase === i ? 'step' : undefined}>
            {i < phase ? '✓ ' : ''}
            {label}
          </span>
        ))}
      </div>
      <div className="readout">
        <strong>
          {restored
            ? '✓ Recovered in ' + run.recoverySeconds.toFixed(1) + ' s'
            : elapsed < 0
              ? 'Test starts in ' + (-elapsed).toFixed(1) + ' s'
              : left.toFixed(1) + ' s until recorded recovery'}
        </strong>
        <span>
          {run.type === 'KILL_PAYMENT'
            ? 'Payment ' + copies(payment)
            : run.type === 'SPIKE_TRAFFIC'
              ? 'Catalog ' + copies(catalog)
              : 'Gateway p95 ' +
                (frame.metrics.p95 == null ? '—' : Math.round(frame.metrics.p95) + ' ms')}
        </span>
      </div>
      <p aria-live="polite">{detail}</p>
      <div className="replay-progress">
        <span>
          {finished ? 'Replay complete' : Math.max(0, elapsed).toFixed(1) + ' s since fault'}
        </span>
        <input
          aria-label="Replay position"
          type="range"
          min="0"
          max={end - start}
          step="1"
          value={clock - start}
          onChange={(e) => seek(start + Number(e.target.value))}
          aria-valuetext={((clock - start) / 1000).toFixed(1) + ' seconds into replay'}
        />
        <button
          onClick={
            finished
              ? () => seek(run.frames.find((f) => f.fault)?.ts ?? run.faultStartedAt)
              : () => seek(end)
          }
        >
          {finished ? 'Review fault' : 'Show result'}
        </button>
      </div>
    </section>
  );
}
