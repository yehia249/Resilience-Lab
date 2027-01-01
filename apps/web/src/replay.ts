import { useEffect, useRef, useState } from 'react';
import type {
  Recording,
  RecordingIndex,
  RecordingSummary,
} from '../../../packages/common/src/recordings';
import { loadReplayData } from './replay-loader';
import type { FaultType } from '../../../packages/common/src/schemas';
const base = import.meta.env.BASE_URL;
export function useReplay(enabled: boolean) {
  const [index, setIndex] = useState<RecordingIndex | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [clock, setClock] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const cycles = useRef<Record<string, number>>({});
  const requestVersion = useRef(0);
  async function open(summary: RecordingSummary, play: boolean) {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    try {
      const data = await loadReplayData<Recording>(base + summary.file, 'recording');
      if (version !== requestVersion.current) return;
      setRecording(data);
      setClock(data.frames[0].ts);
      setPlaying(play);
    } catch (e) {
      if (version === requestVersion.current) setError((e as Error).message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (!enabled) {
      setPlaying(false);
      return;
    }
    let active = true;
    void loadReplayData<RecordingIndex>(base + 'recordings/index.json', 'index')
      .then((parsed) => {
        if (!active) return;
        setIndex(parsed);
        const latest =
          parsed.runs
            .filter((r) => r.type === 'KILL_PAYMENT')
            .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))[0] ?? parsed.runs.at(-1);
        if (latest) void open(latest, true);
        else setError('Real recordings are still being captured. No sample data is generated.');
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [enabled]);
  const end = recording?.frames.at(-1)?.ts ?? 0;
  const finished = !!recording && clock >= end;
  const position = recording
    ? Math.max(
        0,
        recording.frames.reduce((i, f, j) => (f.ts <= clock ? j : i), 0),
      )
    : 0;
  const clearedAt =
    recording?.frames.find((f) => f.ts >= recording.faultStartedAt && !f.fault)?.ts ?? end;
  // Advance the recorded clock through gaps. Only display measured snapshots.
  useEffect(() => {
    if (!enabled || !recording || !playing || finished || loading) return;
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const delta = (now - previous) * speed;
      previous = now;
      setClock((t) => Math.min(end, t + delta));
    }, 100);
    return () => clearInterval(timer);
  }, [enabled, playing, recording, finished, speed, end, loading]);
  function seek(t: number) {
    if (!recording) return;
    setPlaying(false);
    setClock(Math.max(recording.frames[0].ts, Math.min(t, end)));
  }
  function restart() {
    if (!recording) return;
    setClock(recording.frames[0].ts);
    setPlaying(true);
  }
  async function selectFault(type: FaultType) {
    const runs =
      index?.runs
        .filter((r) => r.type === type)
        .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)) ?? [];
    if (!runs.length) {
      setError('This fault has no published real recording yet. Capture is still running.');
      return;
    }
    const count = cycles.current[type] ?? 0;
    cycles.current[type] = count + 1;
    await open(runs[count % runs.length], true);
  }
  function seekCheckout() {
    if (!recording) return null;
    const now = recording.frames[position].ts;
    const checkout =
      recording.checkouts.filter((c) => c.ts <= now).at(-1) ?? recording.checkouts[0];
    if (checkout) {
      const i = recording.frames.findIndex((f) => f.ts >= checkout.ts);
      if (i >= 0) seek(recording.frames[i].ts);
      setPlaying(false);
    }
    return checkout ?? null;
  }
  const frame = recording?.frames[position] ?? null;
  const history = recording && frame ? recording.frames.slice(0, position + 1) : [];
  return {
    index,
    recording,
    frame,
    history,
    position,
    playing: playing && !finished,
    clock,
    seek,
    finished,
    clearedAt,
    speed,
    error,
    loading,
    selectFault,
    seekCheckout,
    setSpeed,
    toggle: () => (finished ? restart() : setPlaying((v) => !v)),
    restart,
  };
}
