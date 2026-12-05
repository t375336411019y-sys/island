import { invoke } from "@tauri-apps/api/core";
import { notify, setState } from "../island/store";

export type RecAudio = "none" | "system" | "both";
let rec: MediaRecorder | null = null;
let streams: MediaStream[] = [];
let ctx: AudioContext | null = null;

/** Запись экрана через getDisplayMedia + MediaRecorder; куски по 1 с пишутся на диск (в ОЗУ не копятся). Формат WebM. */
export async function startRecording(audio: RecAudio) {
  try {
    const disp = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: audio !== "none" });
    streams = [disp];
    const tracks: MediaStreamTrack[] = [...disp.getVideoTracks()];
    if (audio !== "none") {
      ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      if (disp.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(disp.getAudioTracks())).connect(dest);
      if (audio === "both") {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        streams.push(mic);
        ctx.createMediaStreamSource(mic).connect(dest);
      }
      tracks.push(...dest.stream.getAudioTracks());
    }
    await invoke<string>("rec_start");
    rec = new MediaRecorder(new MediaStream(tracks), { mimeType: "video/webm;codecs=vp9,opus", videoBitsPerSecond: 6_000_000 });
    rec.ondataavailable = async (e) => { if (e.data.size) await invoke("rec_append", new Uint8Array(await e.data.arrayBuffer())); };
    rec.onstop = () => cleanup();
    disp.getVideoTracks()[0].onended = () => stopRecording();
    rec.start(1000);
    setState({ rec: { on: true, since: Date.now() }, mode: "capsule" });
  } catch (e) {
    cleanup(); notify("Запись не запущена");
  }
}

export async function stopRecording() {
  if (rec && rec.state !== "inactive") rec.stop();
  rec = null;
  const p = await invoke<string>("rec_finish").catch(() => "");
  setState({ rec: { on: false, since: 0 } });
  notify(p ? "Запись сохранена" : "Готово");
}

function cleanup() {
  streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
  streams = []; ctx?.close().catch(() => {}); ctx = null;
}
