import { NextResponse } from "next/server";
import { TrackSource } from "livekit-server-sdk";
import {
  getCurrentUser,
  hostIdOf,
  isValidRoom,
  roomService,
} from "@/lib/prayer";

const ALL_MEDIA_SOURCES = [
  TrackSource.CAMERA,
  TrackSource.MICROPHONE,
  TrackSource.SCREEN_SHARE,
  TrackSource.SCREEN_SHARE_AUDIO,
];

type ModerationAction =
  | "silence"
  | "allow"
  | "mute-microphone"
  | "restrict-microphone"
  | "allow-microphone"
  | "mute-camera"
  | "stop-camera"
  | "allow-camera"
  | "remove"
  | "end";

function updateSourcePermission(
  permission: NonNullable<
    Awaited<ReturnType<ReturnType<typeof roomService>["getParticipant"]>>["permission"]
  >,
  source: TrackSource,
  allowed: boolean,
) {
  const existing = permission.canPublishSources ?? [];

  if (allowed) {
    return {
      ...permission,
      canPublishSources:
        existing.length === 0
          ? []
          : existing.includes(source)
            ? [...existing]
            : [...existing, source],
    };
  }

  if (existing.length === 0) {
    if (!permission.canPublish) {
      return {
        ...permission,
        canPublish: false,
        canPublishSources: [],
      };
    }

    return {
      ...permission,
      canPublishSources: ALL_MEDIA_SOURCES.filter((item) => item !== source),
    };
  }

  const nextSources = existing.filter((item) => item !== source);

  return nextSources.length === 0
    ? { ...permission, canPublish: false, canPublishSources: [] }
    : { ...permission, canPublishSources: nextSources };
}

function participantRole(metadata: string): "host" | "participant" | "listener" | null {
  try {
    const parsed = JSON.parse(metadata);
    return parsed.role === "host" ||
      parsed.role === "participant" ||
      parsed.role === "listener"
      ? parsed.role
      : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as
    | { room?: unknown; identity?: unknown; action?: unknown }
    | null;

  if (
    !body ||
    typeof body.room !== "string" ||
    !isValidRoom(body.room) ||
    typeof body.action !== "string"
  ) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const room = body.room;
  const action = body.action as ModerationAction;
  const identity = body.identity;

  const validActions: ModerationAction[] = [
    "silence",
    "allow",
    "mute-microphone",
    "restrict-microphone",
    "allow-microphone",
    "mute-camera",
    "stop-camera",
    "allow-camera",
    "remove",
    "end",
  ];

  if (!validActions.includes(action)) {
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }

  if (
    action !== "end" &&
    (typeof identity !== "string" || !identity.trim())
  ) {
    return NextResponse.json(
      { error: "A participant identity is required." },
      { status: 400 },
    );
  }

  const user = await getCurrentUser(req);

  if (!user || hostIdOf(room) !== user.id) {
    return NextResponse.json(
      { error: "Only the host can do this." },
      { status: 403 },
    );
  }

  const svc = roomService();

  try {
    if (action === "end") {
      await svc.deleteRoom(room);
      return NextResponse.json({ ok: true });
    }

    const participant = await svc.getParticipant(room, identity as string);

    if (action === "remove") {
      await svc.removeParticipant(room, identity as string);
      return NextResponse.json({ ok: true });
    }

    const isMicrophone = [
      "silence",
      "allow",
      "mute-microphone",
      "restrict-microphone",
      "allow-microphone",
    ].includes(action);

    const source = isMicrophone
      ? TrackSource.MICROPHONE
      : TrackSource.CAMERA;

    const track = participant.tracks.find(
      (item) => item.source === source,
    );

    const shouldRestrict =
      action === "silence" ||
      action === "restrict-microphone" ||
      action === "stop-camera";

    const shouldMute =
      action === "mute-microphone" ||
      action === "mute-camera" ||
      shouldRestrict;

    if (
      (action === "mute-microphone" || action === "mute-camera") &&
      !track
    ) {
      return NextResponse.json(
        { error: "This participant has no published track to mute." },
        { status: 409 },
      );
    }

    const needsPermissionCheck =
      shouldRestrict ||
      ["allow", "allow-microphone", "allow-camera"].includes(action);

    if (needsPermissionCheck && !participant.permission) {
      return NextResponse.json(
        { error: "Participant permissions could not be read safely." },
        { status: 409 },
      );
    }

    if (
      !shouldRestrict &&
      ["allow", "allow-microphone", "allow-camera"].includes(action)
    ) {
      const role = participantRole(participant.metadata);
      if (!role || role === "listener") {
        return NextResponse.json(
          { error: "Participant role cannot be granted publishing permissions." },
          { status: 409 },
        );
      }
    }

    if (shouldMute && track && !track.muted) {
      await svc.mutePublishedTrack(
        room,
        identity as string,
        track.sid,
        true,
      );
    }

    const shouldUpdatePermission =
      shouldRestrict ||
      action === "allow" ||
      action === "allow-microphone" ||
      action === "allow-camera";

    if (shouldUpdatePermission) {
      const permission = participant.permission;

      if (!permission) {
        return NextResponse.json(
          { error: "Participant permissions could not be read safely." },
          { status: 409 },
        );
      }

      let nextPermission = updateSourcePermission(
        permission,
        source,
        !shouldRestrict,
      );

      if (!shouldRestrict) {
        const role = participantRole(participant.metadata);

        if (!role) {
          return NextResponse.json(
            { error: "Participant role could not be verified. Permissions were not changed." },
            { status: 409 },
          );
        }

        if (role === "listener") {
          return NextResponse.json(
            { error: "Listeners cannot be granted publishing permissions." },
            { status: 409 },
          );
        }

        if (
          !permission.canPublish &&
          (permission.canPublishSources ?? []).length === 0
        ) {
          nextPermission = {
            ...nextPermission,
            canPublish: false,
            canPublishSources: [source],
          };
        }
      }

      await svc.updateParticipant(room, identity as string, {
        permission: nextPermission,
      });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "That action could not be completed. The participant may have left." },
      { status: 502 },
    );
  }
}
