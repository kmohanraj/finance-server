import type { RequestHandler } from "express";
import { cpus, freemem, totalmem } from "node:os";
import { performance } from "node:perf_hooks";

const empty = () => ({ requests: 0, clientErrors: 0, serverErrors: 0, duration: 0 });
const second = () => Math.floor(performance.now() / 1000);

// One aggregate per second, independent of the number of requests.
export function createTrafficMonitor() {
  const samples = new Map<number, ReturnType<typeof empty> & { at: number }>();
  function record(status: number, duration: number, at = second()) {
    const slot = at % 300;
    let sample = samples.get(slot);
    if (sample?.at !== at) {
      sample = { at, ...empty() };
      samples.set(slot, sample);
    }
    sample.requests++;
    sample.duration += duration;
    if (status >= 500) sample.serverErrors++;
    else if (status >= 400) sample.clientErrors++;
  }
  function snapshot(now = second()) {
    const total = empty();
    const minutes = Array.from({ length: 5 }, empty);
    for (const sample of samples.values()) {
      const age = now - sample.at;
      if (age < 0 || age >= 300) continue;
      for (const target of [total, minutes[4 - Math.floor(age / 60)]]) {
        target.requests += sample.requests;
        target.duration += sample.duration;
        target.clientErrors += sample.clientErrors;
        target.serverErrors += sample.serverErrors;
      }
    }
    const summarize = ({ duration, ...counts }: ReturnType<typeof empty>) => ({
      ...counts, averageMs: counts.requests ? Math.round(duration / counts.requests) : null
    });
    return { ...summarize(total), minutes: minutes.map(summarize) };
  }
  return { record, snapshot };
}

const traffic = createTrafficMonitor();
export const measureTraffic: RequestHandler = (req, res, next) => {
  if (!/^\/system-health\/?$/i.test(req.path)) {
    const start = performance.now();
    res.once("finish", () => traffic.record(res.statusCode, performance.now() - start));
  }
  next();
};

function cpuTimes() {
  let idle = 0, total = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    total += times.idle + times.user + times.nice + times.sys + times.irq;
  }
  return { idle, total };
}
let previous = cpuTimes();
let cpuPercent: number | null = null;
setInterval(() => {
  const current = cpuTimes();
  const elapsed = current.total - previous.total;
  const idle = current.idle - previous.idle;
  cpuPercent = elapsed > 0 && idle >= 0 && idle <= elapsed ? Math.round(100 * (1 - idle / elapsed)) : null;
  previous = current;
}, 5000).unref();

export async function systemSnapshot(probe: () => Promise<unknown>) {
  const start = performance.now();
  let databaseMs: number | null = null;
  try {
    await probe();
    databaseMs = Math.round(performance.now() - start);
  } catch {
    // Do not send driver errors or connection details to the browser.
  }
  const memory = totalmem();
  return {
    checkedAt: new Date().toISOString(),
    server: { cpuPercent, totalBytes: memory, usedBytes: memory - freemem(),
      processBytes: process.memoryUsage.rss(), uptimeSeconds: Math.floor(process.uptime()) },
    databaseMs,
    api: traffic.snapshot()
  };
}
