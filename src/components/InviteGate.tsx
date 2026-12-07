import { useState, type FormEvent } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { DEMO_PROJECTS } from "../data/demoProjects";
import { SITE_COPY } from "../data/siteCopy";
import { isWebCryptoAvailable } from "../services/cryptoService";
import {
  isFirebaseSyncEnabled,
  validateAndUnlockInvite,
} from "../services/inviteService";
import type { InviteValidationResult, ThemeMode } from "../types/viewer";

interface InviteGateProps {
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onOpenAdminPortal: () => void;
  onUnlocked: (result: InviteValidationResult) => void;
}

export function InviteGate({
  themeMode,
  onToggleTheme,
  onOpenAdminPortal,
  onUnlocked,
}: InviteGateProps) {
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [activeStep, setActiveStep] = useState<number>(-1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const firebaseEnabled = isFirebaseSyncEnabled();
  const cryptoOk = isWebCryptoAvailable();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    setActiveStep(0);

    const result = await validateAndUnlockInvite(code, (step) => {
      setActiveStep(step);
    });

    setSubmitting(false);

    if (!result.ok) {
      setActiveStep(-1);
      setErrorMessage(result.message);
      return;
    }

    onUnlocked(result);
  }

  return (
    <div className="gate-backdrop">
      <div className="gate-grid-overlay" aria-hidden="true" />
      <div className="gate-top-actions">
        <Badge
          label={firebaseEnabled ? "Firebase Spark 雲端模式" : "本機降級示範模式"}
          variant={firebaseEnabled ? "success" : "info"}
        />
        <Button
          label="管理者上傳端"
          variant="secondary"
          size="sm"
          onClick={onOpenAdminPortal}
        />
        <Button
          label={themeMode === "dark" ? "切換亮色" : "切換深色"}
          variant="secondary"
          size="sm"
          onClick={onToggleTheme}
        />
      </div>

      <section className="gate-card" aria-label="案件邀請碼驗證閘道">
        <div className="gate-eyebrow-row">
          <span className="studio-mark" aria-hidden="true" />
          <span className="studio-brand">{SITE_COPY.brand}</span>
        </div>

        <Heading level={1}>{SITE_COPY.appTitle}</Heading>
        <Text as="p" display="block" color="secondary">
          {SITE_COPY.gateSubtitle}
        </Text>

        {!cryptoOk && (
          <div className="gate-alert-wrap">
            <Banner
              status="warning"
              title="目前環境未啟用 Web Crypto API"
              description={SITE_COPY.cryptoUnavailableHelp}
            />
          </div>
        )}

        <form className="gate-form" onSubmit={handleSubmit}>
          <label className="gate-label" htmlFor="invite-code-input">
            案件邀請碼（一案一碼）
          </label>
          <div className="gate-input-row">
            <input
              id="invite-code-input"
              type="text"
              className="gate-input"
              placeholder="例如：ARCH-IFC-999"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={submitting}
              autoComplete="off"
              spellCheck={false}
            />
            <Button
              label={submitting ? "解密中..." : "解密看圖"}
              variant="primary"
              type="submit"
              isLoading={submitting}
              isDisabled={submitting || !cryptoOk}
            />
          </div>
        </form>

        {errorMessage && (
          <div className="gate-error-box" role="alert">
            {errorMessage}
          </div>
        )}

        {submitting && (
          <div className="telemetry-box" aria-live="polite">
            {SITE_COPY.telemetrySteps.map((stepText, idx) => {
              const state =
                idx < activeStep
                  ? "done"
                  : idx === activeStep
                    ? "active"
                    : "pending";
              return (
                <div key={stepText} className={`telemetry-row is-${state}`}>
                  <span className="telemetry-dot" aria-hidden="true" />
                  <span>{stepText}</span>
                </div>
              );
            })}
          </div>
        )}

        {!firebaseEnabled && (
          <div className="demo-codes-box">
            <div className="demo-codes-title">示範測試邀請碼（點擊快速帶入）</div>
            <div className="demo-codes-list">
              {DEMO_PROJECTS.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  className="demo-code-chip"
                  onClick={() => {
                    setCode(item.code);
                    setErrorMessage(null);
                  }}
                >
                  <span className="demo-code-key">{item.code}</span>
                  <span className="demo-code-meta">
                    {item.mode === "ifc-sync"
                      ? "IFC 連動"
                      : item.mode === "3d"
                        ? "純 3D"
                        : "純 2D"}
                  </span>
                </button>
              ))}
            </div>
            <p className="gate-helper-note">{SITE_COPY.localFallbackNotice}</p>
          </div>
        )}

        <footer className="gate-disclaimer">{SITE_COPY.privacyDisclaimer}</footer>
      </section>
    </div>
  );
}
