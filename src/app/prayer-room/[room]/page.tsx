"use client";

import { authFetch } from "@/lib/prayer-client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  LiveKitRoom,
  VideoConference,
  useParticipants,
  RoomAudioRenderer,
} from "@livekit/components-react";
import "@livekit/components-styles";

export default function PrayerRoom() {
  const { room } = useParams<{ room: string }>();
  const router = useRouter();
  const [token, setToken] = useState("");
  const [role, setRole] = useState("");
  const [authenticatedAs, setAuthenticatedAs] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [listen, setListen] = useState<boolean | null>(null);

  useEffect(() => {
    if (listen === null) return;

    authFetch("/api/prayer/token", {
      method: "POST",
      body: JSON.stringify({ room, listenOnly: listen }),
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setToken(d.token);
        setRole(d.role);
        setAuthenticatedAs(d.authenticatedAs);
      })
      .catch((e) => setErr(e.message));
  }, [room, listen]);

  const copy = async () => {
    await navigator.clipboard.writeText(location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (err) {
    return (
      <p role="alert" style={{ padding: 24, color: "#ffb4a8" }}>
        {err} <button onClick={() => router.push("/prayer-room")}>Back</button>
      </p>
    );
  }

  if (listen === null) {
    return (
      <main style={{ maxWidth: 420, margin: "0 auto", padding: 24, color: "#f3efe6" }}>
        <h1>Join prayer</h1>
        <p>Allow camera and microphone access when your browser asks.</p>
        <button onClick={() => setListen(false)} style={b}>
          Join with camera and mic
        </button>
        <button
          onClick={() => setListen(true)}
          style={{
            ...b,
            background: "transparent",
            color: "#c9a84c",
            border: "1px solid #c9a84c",
          }}
        >
          Listen only
        </button>
      </main>
    );
  }

  if (!token) {
    return <p style={{ padding: 24, color: "#f3efe6" }}>Connecting…</p>;
  }

  return (
    <LiveKitRoom
      serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
      token={token}
      connect
      video={false}
      audio={false}
      data-lk-theme="default"
      style={{ height: "100dvh" }}
      onDisconnected={() => router.push("/prayer-room")}
      onError={(e) =>
        setErr(
          "Connection problem: " +
            e.message +
            " | LiveKit URL in browser: " +
            (process.env.NEXT_PUBLIC_LIVEKIT_URL ? "set" : "MISSING"),
        )
      }
    >
      <VideoConference />
      <RoomAudioRenderer />

      <div
        style={{
          position: "fixed",
          top: 8,
          right: 8,
          display: "flex",
          gap: 8,
          zIndex: 20,
        }}
      >
        <button onClick={copy} style={chip}>
          {copied ? "Link copied" : "Copy invite link"}
        </button>
        <span style={{ ...chip, cursor: "default" }}>
          API role: {role || "loading"}
        </span>
        <span style={{ ...chip, cursor: "default" }}>
          Signed in as: {authenticatedAs || "loading"}
        </span>
        {role === "host" && <HostPanel room={room} />}
      </div>
    </LiveKitRoom>
  );
}

function HostPanel({ room }: { room: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const people = useParticipants();

  const act = async (
    identity: string,
    action: string,
    confirmation?: string,
  ) => {
    if (busy) return;
    if (confirmation && !window.confirm(confirmation)) return;

    setBusy(true);
    setStatus("");
    setStatusIsError(false);

    try {
      const response = await authFetch("/api/prayer/moderate", {
        method: "POST",
        body: JSON.stringify({ room, identity, action }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "The action could not be completed.");
      }

      const messages: Record<string, string> = {
        "mute-microphone": "Participant microphone muted.",
        "restrict-microphone": "Participant microphone restricted.",
        "allow-microphone": "Microphone permission restored.",
        "mute-camera": "Participant camera muted.",
        "stop-camera": "Participant camera stopped and restricted.",
        "allow-camera": "Camera permission restored.",
        silence: "Participant microphone restricted.",
        allow: "Microphone permission restored.",
        remove: "Participant removed.",
        end: "Prayer room ended.",
      };

      setStatus(messages[action] || "Action completed.");
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "The action could not be completed.",
      );
      setStatusIsError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ position: "relative" }}>
      <button
        onClick={() => setOpen(!open)}
        style={chip}
        aria-expanded={open}
      >
        Manage people ({people.length})
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            right: 0,
            background: "#0f2236",
            border: "1px solid #3a516b",
            borderRadius: 10,
            padding: 12,
            marginTop: 6,
            width: 300,
            maxWidth: "calc(100vw - 24px)",
            maxHeight: "70dvh",
            overflowY: "auto",
            color: "#f3efe6",
            boxShadow: "0 8px 24px rgba(0,0,0,.35)",
          }}
        >
          <strong>Prayer room controls</strong>

          {people.map((p) => (
            <div
              key={p.identity}
              style={{
                padding: "10px 0",
                borderBottom: "1px solid #223a55",
              }}
            >
              <div style={{ fontSize: 13, marginBottom: 8 }}>
                {p.name || p.identity}
                {p.isLocal ? " (you)" : ""}
              </div>

              {!p.isLocal && (
                <>
                  <div style={groupLabel}>MICROPHONE</div>
                  <div style={actionGrid}>
                    <button
                      style={sm}
                      disabled={busy}
                      onClick={() => act(p.identity, "mute-microphone")}
                    >
                      Mute
                    </button>
                    <button
                      style={sm}
                      disabled={busy}
                      onClick={() => act(p.identity, "restrict-microphone")}
                    >
                      Restrict
                    </button>
                    <button
                      style={sm}
                      disabled={busy}
                      onClick={() => act(p.identity, "allow-microphone")}
                    >
                      Allow
                    </button>
                  </div>

                  <div style={groupLabel}>CAMERA</div>
                  <div style={actionGrid}>
                    <button
                      style={sm}
                      disabled={busy}
                      onClick={() => act(p.identity, "mute-camera")}
                    >
                      Mute
                    </button>
                    <button
                      style={sm}
                      disabled={busy}
                      onClick={() => act(p.identity, "stop-camera")}
                    >
                      Stop
                    </button>
                    <button
                      style={sm}
                      disabled={busy}
                      onClick={() => act(p.identity, "allow-camera")}
                    >
                      Allow
                    </button>
                  </div>

                  <button
                    style={{ ...sm, marginTop: 8, color: "#ffb4a8" }}
                    disabled={busy}
                    onClick={() =>
                      act(
                        p.identity,
                        "remove",
                        "Remove this person from the prayer room?",
                      )
                    }
                  >
                    Remove participant
                  </button>
                </>
              )}
            </div>
          ))}

          {status && (
            <p
              role="status"
              style={{
                fontSize: 12,
                color: statusIsError ? "#ffb4a8" : "#c9d9c5",
                margin: "10px 0",
              }}
            >
              {status}
            </p>
          )}

          <button
            style={{
              ...sm,
              width: "100%",
              marginTop: 12,
              padding: 9,
              background: "#8c2f2f",
              color: "#fff",
            }}
            disabled={busy}
            onClick={() =>
              act(
                "",
                "end",
                "End this prayer room for everyone?",
              )
            }
          >
            End prayer for everyone
          </button>

          {busy && (
            <p style={{ fontSize: 12, color: "#c9a84c" }}>
              Processing…
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const b: React.CSSProperties = {
  display: "block",
  width: "100%",
  padding: 14,
  borderRadius: 10,
  fontSize: 16,
  marginTop: 10,
  border: "none",
  background: "#c9a84c",
  color: "#0f2236",
  cursor: "pointer",
};

const chip: React.CSSProperties = {
  padding: "8px 12px",
  borderRadius: 999,
  border: "1px solid #c9a84c",
  background: "#0f2236",
  color: "#f3efe6",
  fontSize: 13,
  cursor: "pointer",
};

const sm: React.CSSProperties = {
  padding: "6px 8px",
  borderRadius: 6,
  border: "1px solid #3a516b",
  background: "#162e47",
  color: "#f3efe6",
  fontSize: 12,
  cursor: "pointer",
};

const groupLabel: React.CSSProperties = {
  fontSize: 10,
  letterSpacing: 1,
  color: "#c9a84c",
  margin: "8px 0 5px",
};

const actionGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
  gap: 5,
};
