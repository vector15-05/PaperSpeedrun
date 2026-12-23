/** Run an external tool (ffmpeg, ImageMagick, ...) and fail with its stderr if it fails. */
export async function runCommand(
  cmd: string[],
  { timeoutMs = 60_000, cwd }: { timeoutMs?: number; cwd?: string } = {},
): Promise<{ stdout: string; stderr: string }> {
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", timeout: timeoutMs, cwd });
  const [code, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  if (code !== 0) {
    const reason = proc.signalCode ? `killed (${proc.signalCode})` : `exit ${code}`;
    throw new Error(`${cmd[0]} failed, ${reason}: ${stderr.trim().slice(-300)}`);
  }
  return { stdout, stderr };
}
