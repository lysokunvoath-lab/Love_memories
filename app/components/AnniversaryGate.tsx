"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useState, type FormEvent } from "react";

type AnniversaryGateProps = {
  initialError?: string;
  onUnlock: (anniversaryDate: string) => void;
};

function isUnlockResponse(value: unknown): value is { unlocked: true } {
  return (
    typeof value === "object" &&
    value !== null &&
    "unlocked" in value &&
    value.unlocked === true
  );
}

function getErrorMessage(value: unknown) {
  if (typeof value === "object" && value !== null && "error" in value && typeof value.error === "string") {
    return value.error;
  }
  return "We couldn't check that date. Please try again.";
}

export default function AnniversaryGate({ initialError = "", onUnlock }: AnniversaryGateProps) {
  const reduceMotion = useReducedMotion();
  const [anniversaryDate, setAnniversaryDate] = useState("");
  const [error, setError] = useState(initialError);
  const [checking, setChecking] = useState(false);

  async function submitDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setChecking(true);

    try {
      const response = await fetch("/api/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: anniversaryDate }),
      });
      const result: unknown = await response.json();

      if (!response.ok) {
        setError(getErrorMessage(result));
        return;
      }

      if (isUnlockResponse(result)) {
        onUnlock(anniversaryDate);
        return;
      }

      setError("We couldn't check that date. Please try again.");
    } catch {
      setError("We couldn't reach the anniversary check. Please try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <main className="anniversary-gate">
      <div className="gate-background" aria-hidden="true" />
      <header className="gate-header">
        <a className="brand" href="#unlock" aria-label="Our Memories">
          Our <span>Memories</span>
        </a>
        <span className="gate-header-label">A PRIVATE COLLECTION</span>
      </header>

      <motion.section
        id="unlock"
        className="gate-panel"
        aria-labelledby="gate-title"
        initial={reduceMotion ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: "easeOut" }}
      >
        <p className="eyebrow">A LITTLE SECRET</p>
        <h1 id="gate-title">
          When did our
          <br />
          <em>story begin?</em>
        </h1>
        <p className="gate-description">
          Enter our anniversary date to unlock all the moments we keep.
        </p>

        <form className="gate-form" onSubmit={submitDate}>
          <label htmlFor="anniversary-date">OUR ANNIVERSARY</label>
          <input
            id="anniversary-date"
            name="anniversaryDate"
            type="date"
            value={anniversaryDate}
            onChange={(event) => setAnniversaryDate(event.currentTarget.value)}
            required
            disabled={checking}
            aria-describedby={error ? "anniversary-error" : undefined}
          />
          {error && <p className="gate-error" id="anniversary-error" role="alert">{error}</p>}
          <button className="button gate-submit" type="submit" disabled={checking || !anniversaryDate}>
            {checking ? "CHECKING..." : "UNLOCK OUR MEMORIES"}
          </button>
        </form>
        <p className="gate-footnote">ONLY WE KNOW THE DAY</p>
      </motion.section>
    </main>
  );
}
