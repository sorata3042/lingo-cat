export type SoundEffect = 'correct' | 'complete' | 'celebrate';

/** The slices of the Web Audio API the player uses (injectable for tests). */
export interface AudioParamLike {
    setValueAtTime(value: number, time: number): unknown;
    linearRampToValueAtTime(value: number, time: number): unknown;
}
export interface AudioNodeLike {
    connect(destination: unknown): unknown;
    disconnect(): void;
}
export interface OscillatorLike extends AudioNodeLike {
    type: string;
    frequency: AudioParamLike;
    start(time: number): void;
    stop(time: number): void;
}
export interface GainLike extends AudioNodeLike {
    gain: AudioParamLike;
}
export interface AudioContextLike {
    readonly currentTime: number;
    readonly state: string;
    readonly destination: unknown;
    createOscillator(): OscillatorLike;
    createGain(): GainLike;
    resume(): Promise<void>;
    close(): Promise<void>;
}
export type AudioContextFactory = () => AudioContextLike | null;

/** Soft, short tones: [frequency in Hz, offset in seconds, duration in seconds, peak gain]. */
type Tone = readonly [number, number, number, number];

const CORRECT: readonly Tone[] = [
    [880, 0, 0.14, 0.05],
    [1318.5, 0.08, 0.2, 0.05],
];
const COMPLETE: readonly Tone[] = [
    [659.3, 0, 0.18, 0.05],
    [784, 0.14, 0.18, 0.05],
    [1046.5, 0.28, 0.4, 0.05],
];
const CELEBRATE: readonly Tone[] = [...COMPLETE, [1318.5, 0.5, 0.6, 0.045]];
/**
 * A low purr under the chime: 24 soft pulses per second, ending about 1.4s in. Phone speakers can't reproduce the
 * 120 Hz fundamental, but a sawtooth's harmonics (240, 360, 480 Hz…) carry it.
 */
const PURR_FREQUENCY = 120;
const PURR_START = 0.2;
const PURR_PULSES = 28;
const PURR_STEP = 1 / 24;
const PURR_PULSE = 0.036;
const PURR_PEAK = 0.055;

/** Longest fades. A tone shorter than three of them (a purr pulse) fades in and out over a third of its length each. */
const ATTACK = 0.015;
const RELEASE = 0.04;

export function createBrowserAudioContext(): AudioContextLike | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctor ? new Ctor() : null;
}

/**
 * Plays synthesized UI sounds. The context is created on the first `play` and closed by `dispose`;
 * a later `play` starts a fresh one. Nothing here ever throws, logs or rejects.
 */
export class SoundPlayer {
    private ctx: AudioContextLike | null = null;
    private nodes: AudioNodeLike[] = [];
    private oscillators: OscillatorLike[] = [];
    /** The effect waiting for `resume()`. Only the latest one is kept: late, piled-up chimes would be noise. */
    private pending: SoundEffect | null = null;

    constructor(private readonly factory: AudioContextFactory = createBrowserAudioContext) {}

    /** Call from a user gesture. */
    play(effect: SoundEffect): void {
        try {
            // A closed context can never play again.
            if (this.ctx?.state === 'closed') this.dispose();
            const ctx = this.ctx ?? this.open();
            if (!ctx) return;
            // 'suspended', or iOS Safari's 'interrupted' (after a call, a lock or an app switch).
            if (ctx.state !== 'running') {
                this.pending = effect;
                ctx.resume().then(
                    () => {
                        // A dispose while resume() was pending must stay silent.
                        if (this.ctx === ctx) this.flush(ctx);
                    },
                    () => undefined,
                );
                return;
            }
            this.pending = null;
            this.schedule(ctx, effect);
        } catch {
            // Web Audio is a nicety.
        }
    }

    dispose(): void {
        const ctx = this.ctx;
        this.ctx = null;
        this.pending = null;
        for (const osc of this.oscillators) {
            try {
                osc.stop(0);
            } catch {
                // Already stopped.
            }
        }
        for (const node of this.nodes) {
            try {
                node.disconnect();
            } catch {
                // Already disconnected.
            }
        }
        this.oscillators = [];
        this.nodes = [];
        if (!ctx) return;
        try {
            ctx.close().catch(() => undefined);
        } catch {
            // Already closed.
        }
    }

    private open(): AudioContextLike | null {
        try {
            this.ctx = this.factory();
        } catch {
            this.ctx = null;
        }
        return this.ctx;
    }

    /** Plays the pending effect once, however many `resume()` calls were waiting. */
    private flush(ctx: AudioContextLike): void {
        const effect = this.pending;
        this.pending = null;
        if (effect) this.schedule(ctx, effect);
    }

    private schedule(ctx: AudioContextLike, effect: SoundEffect): void {
        try {
            const t0 = ctx.currentTime + 0.02;
            const tones = effect === 'correct' ? CORRECT : effect === 'complete' ? COMPLETE : CELEBRATE;
            for (const [freq, offset, duration, peak] of tones) {
                this.tone(ctx, 'sine', freq, t0 + offset, duration, peak);
            }
            if (effect === 'celebrate') {
                for (let i = 0; i < PURR_PULSES; i++) {
                    this.tone(ctx, 'sawtooth', PURR_FREQUENCY, t0 + PURR_START + i * PURR_STEP, PURR_PULSE, PURR_PEAK);
                }
            }
        } catch {
            // Web Audio is a nicety.
        }
    }

    /** One enveloped oscillator, scheduled on the audio clock. */
    private tone(
        ctx: AudioContextLike,
        type: string,
        freq: number,
        start: number,
        duration: number,
        peak: number,
    ): void {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        const end = start + duration;
        const attack = Math.min(ATTACK, duration / 3);
        const release = Math.min(RELEASE, duration / 3);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(peak, start + attack);
        gain.gain.setValueAtTime(peak, end - release);
        gain.gain.linearRampToValueAtTime(0, end);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(end + 0.01);
        this.oscillators.push(osc);
        this.nodes.push(osc, gain);
        const oscList = this.oscillators;
        const nodeList = this.nodes;
        // Ended nodes drop out of the lists so a long session doesn't accumulate them.
        (osc as { onended?: () => void }).onended = () => {
            const i = oscList.indexOf(osc);
            if (i >= 0) oscList.splice(i, 1);
            for (const n of [osc, gain]) {
                const j = nodeList.indexOf(n);
                if (j >= 0) nodeList.splice(j, 1);
            }
        };
    }
}
