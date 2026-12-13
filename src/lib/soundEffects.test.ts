import { describe, expect, it, vi } from 'vitest';

import {
    SoundPlayer,
    type AudioContextLike,
    type GainLike,
    type OscillatorLike,
    type SoundEffect,
} from './soundEffects';

function param() {
    return { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
}

function makeContext(opts: { state?: string; resume?: () => Promise<void>; close?: () => Promise<void> } = {}) {
    const oscillators: (OscillatorLike & {
        frequency: ReturnType<typeof param>;
        start: ReturnType<typeof vi.fn>;
        stop: ReturnType<typeof vi.fn>;
    })[] = [];
    const gains: ReturnType<typeof param>[] = [];
    const ctx = {
        currentTime: 1,
        state: opts.state ?? 'running',
        destination: {},
        createOscillator: () => {
            const osc = {
                type: 'sine',
                frequency: param(),
                connect: vi.fn(),
                disconnect: vi.fn(),
                start: vi.fn(),
                stop: vi.fn(),
            };
            oscillators.push(osc);
            return osc;
        },
        createGain: (): GainLike => {
            const gain = param();
            gains.push(gain);
            return { gain, connect: vi.fn(), disconnect: vi.fn() };
        },
        resume: vi.fn(opts.resume ?? (() => Promise.resolve())),
        close: vi.fn(opts.close ?? (() => Promise.resolve())),
    } satisfies AudioContextLike;
    return { ctx, oscillators, gains };
}

/** A `resume()` whose promises settle only when the test says so. */
function pendingResume() {
    const waiting: (() => void)[] = [];
    return {
        resume: () => new Promise<void>((resolve) => void waiting.push(resolve)),
        releaseAll: async () => {
            for (const resolve of waiting) resolve();
            await new Promise((resolve) => setTimeout(resolve, 0));
        },
    };
}

/** How many tones an effect schedules on a running context. */
function toneCount(effect: SoundEffect): number {
    const { ctx, oscillators } = makeContext();
    new SoundPlayer(() => ctx).play(effect);
    return oscillators.length;
}

describe('SoundPlayer', () => {
    it('creates no context until the first play', () => {
        const factory = vi.fn(() => makeContext().ctx);
        const player = new SoundPlayer(factory);
        expect(factory).not.toHaveBeenCalled();
        player.play('correct');
        expect(factory).toHaveBeenCalledTimes(1);
        player.play('complete');
        expect(factory).toHaveBeenCalledTimes(1);
    });

    it('schedules tones on the audio clock, within 2 seconds', () => {
        const { ctx, oscillators } = makeContext();
        const player = new SoundPlayer(() => ctx);
        player.play('celebrate');
        expect(oscillators.length).toBeGreaterThan(4);
        for (const osc of oscillators) {
            expect(osc.start).toHaveBeenCalledTimes(1);
            const start = osc.start.mock.calls[0][0] as number;
            const stop = osc.stop.mock.calls[0][0] as number;
            expect(start).toBeGreaterThanOrEqual(ctx.currentTime);
            expect(stop).toBeGreaterThan(start);
            expect(stop - ctx.currentTime).toBeLessThan(2);
        }
    });

    it('adds a purr only to celebrate', () => {
        expect(toneCount('celebrate')).toBeGreaterThan(toneCount('complete'));
    });

    it('purrs in a range phone speakers can reproduce: harmonics over a fundamental of at least 100 Hz', () => {
        const { ctx, oscillators, gains } = makeContext();
        new SoundPlayer(() => ctx).play('celebrate');
        const pulses = oscillators.flatMap((osc, i) => (osc.type === 'sawtooth' ? [{ osc, gain: gains[i] }] : []));
        expect(pulses.length).toBeGreaterThan(10);

        for (const { osc, gain } of pulses) {
            const frequency = osc.frequency.setValueAtTime.mock.calls[0][0] as number;
            expect(frequency).toBeGreaterThanOrEqual(100);
            expect(frequency).toBeLessThanOrEqual(150);
            // Click-free: ramps of at least 5ms from and to silence, in order.
            const [[zero, t0], [peak, holdEnd]] = gain.setValueAtTime.mock.calls as [number, number][];
            const [[top, attackEnd], [silence, end]] = gain.linearRampToValueAtTime.mock.calls as [number, number][];
            expect([zero, silence]).toEqual([0, 0]);
            expect(top).toBe(peak);
            expect(peak).toBeGreaterThanOrEqual(0.05);
            expect(peak).toBeLessThanOrEqual(0.08);
            expect(attackEnd - t0).toBeGreaterThan(0.005);
            expect(holdEnd).toBeGreaterThanOrEqual(attackEnd);
            expect(end - holdEnd).toBeGreaterThan(0.005);
        }

        const starts = pulses.map(({ osc }) => osc.start.mock.calls[0][0] as number);
        const rate = (starts.length - 1) / (starts[starts.length - 1] - starts[0]);
        expect(rate).toBeGreaterThanOrEqual(22);
        expect(rate).toBeLessThanOrEqual(26);
        const lastStop = Math.max(...oscillators.map((osc) => osc.stop.mock.calls[0][0] as number));
        expect(lastStop - ctx.currentTime).toBeLessThan(2);
    });

    it('dispose stops nodes and closes the context; double dispose is harmless', () => {
        const { ctx, oscillators } = makeContext();
        const player = new SoundPlayer(() => ctx);
        player.play('correct');
        player.dispose();
        for (const osc of oscillators) expect(osc.stop).toHaveBeenLastCalledWith(0);
        expect(ctx.close).toHaveBeenCalledTimes(1);
        player.dispose();
        expect(ctx.close).toHaveBeenCalledTimes(1);
    });

    it('starts a fresh context when playing after dispose', () => {
        const factory = vi.fn(() => makeContext().ctx);
        const player = new SoundPlayer(factory);
        player.play('correct');
        player.dispose();
        player.play('correct');
        expect(factory).toHaveBeenCalledTimes(2);
    });

    it('resumes a suspended context before playing', async () => {
        const { ctx, oscillators } = makeContext({ state: 'suspended' });
        const player = new SoundPlayer(() => ctx);
        player.play('correct');
        expect(ctx.resume).toHaveBeenCalledTimes(1);
        expect(oscillators).toHaveLength(0);
        await Promise.resolve();
        await Promise.resolve();
        expect(oscillators.length).toBeGreaterThan(0);
    });

    it('resumes an interrupted context (iOS Safari after a call, lock or app switch)', async () => {
        const { resume, releaseAll } = pendingResume();
        const { ctx, oscillators } = makeContext({ state: 'interrupted', resume });
        new SoundPlayer(() => ctx).play('correct');
        expect(ctx.resume).toHaveBeenCalledTimes(1);
        expect(oscillators).toHaveLength(0);
        await releaseAll();
        expect(oscillators).toHaveLength(toneCount('correct'));
    });

    it('replaces a closed context', () => {
        const first = makeContext();
        const second = makeContext();
        const factory = vi.fn().mockReturnValueOnce(first.ctx).mockReturnValueOnce(second.ctx);
        const player = new SoundPlayer(factory);
        player.play('correct');
        first.ctx.state = 'closed';
        player.play('correct');
        expect(factory).toHaveBeenCalledTimes(2);
        expect(first.ctx.resume).not.toHaveBeenCalled();
        expect(first.oscillators).toHaveLength(toneCount('correct'));
        expect(second.oscillators).toHaveLength(toneCount('correct'));
    });

    it('schedules only the latest effect, once, when several plays wait for a resume', async () => {
        const { resume, releaseAll } = pendingResume();
        const { ctx, oscillators } = makeContext({ state: 'suspended', resume });
        const player = new SoundPlayer(() => ctx);
        player.play('correct');
        player.play('complete');
        expect(oscillators).toHaveLength(0);
        await releaseAll();
        expect(oscillators).toHaveLength(toneCount('complete'));
    });

    it('drops a pending effect once a later play found the context running', async () => {
        const { resume, releaseAll } = pendingResume();
        const { ctx, oscillators } = makeContext({ state: 'suspended', resume });
        const player = new SoundPlayer(() => ctx);
        player.play('correct');
        ctx.state = 'running';
        player.play('complete');
        await releaseAll();
        expect(oscillators).toHaveLength(toneCount('complete'));
    });

    it('plays nothing when disposed while resume is pending', async () => {
        const { resume, releaseAll } = pendingResume();
        const { ctx, oscillators } = makeContext({ state: 'suspended', resume });
        const player = new SoundPlayer(() => ctx);
        player.play('correct');
        player.play('complete');
        player.dispose();
        await releaseAll();
        expect(oscillators).toHaveLength(0);
    });

    it('never throws or rejects when the factory, resume or close fail', async () => {
        const unhandled = vi.fn();
        process.on('unhandledRejection', unhandled);
        expect(() => new SoundPlayer(() => null).play('correct')).not.toThrow();
        const throwing = new SoundPlayer(() => {
            throw new Error('blocked');
        });
        expect(() => throwing.play('correct')).not.toThrow();
        const failing = makeContext({
            state: 'suspended',
            resume: () => Promise.reject(new Error('no')),
            close: () => Promise.reject(new Error('no')),
        });
        const player = new SoundPlayer(() => failing.ctx);
        expect(() => player.play('complete')).not.toThrow();
        expect(() => player.dispose()).not.toThrow();
        const syncClose = makeContext({
            close: () => {
                throw new Error('sync');
            },
        });
        const p2 = new SoundPlayer(() => syncClose.ctx);
        p2.play('correct');
        expect(() => p2.dispose()).not.toThrow();
        await new Promise((resolve) => setTimeout(resolve, 0));
        process.off('unhandledRejection', unhandled);
        expect(unhandled).not.toHaveBeenCalled();
    });

    it('default factory yields no context without window', () => {
        expect(() => new SoundPlayer().play('correct')).not.toThrow();
    });
});
