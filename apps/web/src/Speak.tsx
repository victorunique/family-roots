import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
export function Speak({ zh, en }: { zh: string; en: string }) {
  const { t } = useTranslation(),
    [missing, set] = useState(false);
  const synth = window.speechSynthesis;
  useEffect(() => {
    const stop = () => synth?.cancel();
    document.addEventListener("visibilitychange", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", stop);
    };
  }, [synth]);
  function play(language: string, text: string) {
    synth?.cancel();
    const voices = synth?.getVoices().filter((v) => v.localService === true);
    const voice =
      voices?.find((v) => v.lang === language) ??
      voices?.find((v) => v.lang.split("-")[0] === language.split("-")[0]);
    set(!voice);
    if (!voice) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice.lang;
    u.voice = voice;
    u.onerror = () => set(true);
    synth.speak(u);
  }
  return (
    <div className="actions">
      <button onClick={() => play("zh-CN", zh)}>{t("playLocal")} · 中</button>
      <button onClick={() => play("en-GB", en)}>{t("playLocal")} · EN</button>
      <button onClick={() => synth?.cancel()}>{t("stopVoice")}</button>
      {missing && <p role="status">{t("noVoice")}</p>}
    </div>
  );
}
