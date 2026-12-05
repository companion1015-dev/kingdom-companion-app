import { NextRequest } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import {
  forbiddenResponse,
  notFoundResponse,
  successResponse,
  serverErrorResponse,
} from '@/lib/api-response'
import { prisma } from '@/lib/db/client'
import { buildRecordingSignedUrl } from '@/lib/prayer-live/recording'

export const dynamic = 'force-dynamic'

/**
 * GET /api/v1/prayer-live/rooms/:roomName/recordings
 *
 * Private recording access:
 * - Requires an authenticated, active account.
 * - The room host can access recordings belonging to their room.
 * - Administrators can access recordings for any room.
 * - Other users are denied.
 * - Playback URLs are generated only after authorization.
 */
export const GET = withAuth(async (
  _req: NextRequest,
  user,
  context,
) => {
  const roomName = context?.params.roomName

  if (!roomName) {
    return notFoundResponse('Prayer room')
  }

  try {
    const room = await prisma.prayerLiveRoom.findFirst({
      where: {
        room_name: roomName,
        deleted_at: null,
      },
      select: {
        id: true,
        host_id: true,
      },
    })

    if (!room) {
      return notFoundResponse('Prayer room')
    }

    const isAdministrator =
      user.role === 'admin' || user.role === 'super_admin'

    const isRoomHost =
      user.role === 'host' && room.host_id === user.id

    if (!isAdministrator && !isRoomHost) {
      return forbiddenResponse(
        'You are not authorized to access recordings for this prayer room.',
      )
    }

    const recordings = await prisma.prayerLiveRecording.findMany({
      where: {
        room_id: room.id,
        status: 'ready',
      },
      orderBy: {
        started_at: 'desc',
      },
      select: {
        id: true,
        filepath: true,
        duration_seconds: true,
        started_at: true,
      },
    })

    const recordingsWithUrls = await Promise.all(
      recordings.map(async (recording) => ({
        id: recording.id,
        file_url: await buildRecordingSignedUrl(recording.filepath),
        duration_seconds: recording.duration_seconds,
        started_at: recording.started_at,
      })),
    )

   const response = successResponse(
  recordingsWithUrls,
  'Recordings retrieved successfully.',
)

response.headers.set('Cache-Control', 'private, no-store, max-age=0')
response.headers.set('Pragma', 'no-cache')
response.headers.set('Vary', 'Authorization, Cookie')

return response
  } catch (error) {
    console.error('[prayer-live] list recordings failed:', error)
    return serverErrorResponse()
  }
})
