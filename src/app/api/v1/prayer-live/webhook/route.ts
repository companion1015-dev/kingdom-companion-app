
import { NextRequest, NextResponse } from 'next/server'
import { WebhookReceiver, EgressStatus } from 'livekit-server-sdk'
import { prisma } from '@/lib/db/client'
import { verifyRecordingObject } from '@/lib/prayer-live/recording'

export const dynamic = 'force-dynamic'

const receiver = new WebhookReceiver(
  process.env.LIVEKIT_WEBHOOK_API_KEY ?? '',
  process.env.LIVEKIT_WEBHOOK_API_SECRET ?? '',
)

/**
 * POST /api/v1/prayer-live/webhook
 *
 * Verifies LiveKit Egress completion events and confirms that
 * the resulting MP4 exists in private Cloudflare R2 before
 * marking a recording as ready.
 */
export async function POST(req: NextRequest) {
  const body = await req.text()
  const authHeader = req.headers.get('authorization') ?? undefined

  let event

  try {
    event = await receiver.receive(body, authHeader)
  } catch (error) {
    console.error(
      '[prayer-live] webhook signature verification failed:',
      error,
    )

    return NextResponse.json(
      { error: 'Invalid signature' },
      { status: 401 },
    )
  }

  if (event.event !== 'egress_ended' || !event.egressInfo) {
    return NextResponse.json({ ok: true })
  }

  const info = event.egressInfo

  try {
    const recording = await prisma.prayerLiveRecording.findUnique({
      where: { egress_id: info.egressId },
      select: {
        id: true,
        filepath: true,
        status: true,
      },
    })

    if (!recording) {
      console.error(
        '[prayer-live] webhook received for unknown Egress ID:',
        info.egressId,
      )

      return NextResponse.json(
        { error: 'Recording not registered yet' },
        { status: 500 },
      )
    }

    // Duplicate or already-finalized events must not overwrite the result.
    if (recording.status === 'ready' || recording.status === 'failed') {
      return NextResponse.json({ ok: true })
    }

    if (info.status !== EgressStatus.EGRESS_COMPLETE) {
      await prisma.prayerLiveRecording.updateMany({
        where: {
          egress_id: info.egressId,
          status: { in: ['recording', 'processing'] },
        },
        data: {
          status: 'failed',
          error: info.error || 'Recording failed.',
        },
      })

      return NextResponse.json({ ok: true })
    }

    const fileResult = info.fileResults?.[0]
    const returnedFilepath = fileResult?.filename

    if (!returnedFilepath || returnedFilepath !== recording.filepath) {
      console.error(
        '[prayer-live] Egress filepath mismatch:',
        info.egressId,
      )

      await prisma.prayerLiveRecording.updateMany({
        where: {
          egress_id: info.egressId,
          status: { in: ['recording', 'processing'] },
        },
        data: {
          status: 'failed',
          error: 'Recording output filepath did not match the saved filepath.',
        },
      })

      return NextResponse.json({ ok: true })
    }

    // Confirm that the completed MP4 really exists in private R2.
    const objectExists = await verifyRecordingObject(recording.filepath)

    if (!objectExists) {
      throw new Error('Recording file is missing or empty in R2.')
    }

    const durationNs = fileResult.duration ?? BigInt(0)

    const updated = await prisma.prayerLiveRecording.updateMany({
      where: {
        egress_id: info.egressId,
        filepath: recording.filepath,
        status: { in: ['recording', 'processing'] },
      },
      data: {
        status: 'ready',
        duration_seconds: Math.round(
          Number(durationNs) / 1_000_000_000,
        ),
      },
    })

    if (updated.count === 0) {
      console.warn(
        '[prayer-live] Recording was not updated; it may already be finalized:',
        info.egressId,
      )
    }
  } catch (error) {
    console.error(
      '[prayer-live] webhook processing failed:',
      error,
    )

    return NextResponse.json(
      { error: 'Internal error' },
      { status: 500 },
    )
  }

  return NextResponse.json({ ok: true })
}
