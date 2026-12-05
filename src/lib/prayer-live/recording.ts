
import {
  EgressClient,
  EncodedFileOutput,
  EncodedFileType,
  S3Upload,
} from 'livekit-server-sdk'
import { randomUUID } from 'crypto'
import {
  S3Client,
  GetObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const {
  LIVEKIT_API_KEY,
  LIVEKIT_API_SECRET,
  LIVEKIT_URL,
  R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY,
  R2_ACCOUNT_ID,
  R2_BUCKET,
} = process.env

export const RECORDINGS_CONFIGURED = !!(
  LIVEKIT_API_KEY &&
  LIVEKIT_API_SECRET &&
  LIVEKIT_URL &&
  R2_ACCESS_KEY_ID &&
  R2_SECRET_ACCESS_KEY &&
  R2_ACCOUNT_ID &&
  R2_BUCKET
)

if (!RECORDINGS_CONFIGURED) {
  console.error(
    '[prayer-live] Recording is not fully configured. Check LiveKit and R2 environment variables.',
  )
}

const egressClient = new EgressClient(
  LIVEKIT_URL ?? '',
  LIVEKIT_API_KEY ?? '',
  LIVEKIT_API_SECRET ?? '',
)

const r2Client = new S3Client({
  region: 'auto',
  endpoint: R2_ACCOUNT_ID
    ? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
    : undefined,
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID ?? '',
    secretAccessKey: R2_SECRET_ACCESS_KEY ?? '',
  },
  forcePathStyle: true,
})

export async function startRecording(
  roomName: string,
): Promise<{ egressId: string; filepath: string }> {
  if (!RECORDINGS_CONFIGURED) {
    throw new Error('Recording storage is not configured yet.')
  }

  const filepath = `prayer-live/${roomName}/${Date.now()}-${randomUUID()}.mp4`

  const info = await egressClient.startRoomCompositeEgress(roomName, {
    file: new EncodedFileOutput({
      fileType: EncodedFileType.MP4,
      filepath,
      output: {
        case: 's3',
        value: new S3Upload({
          accessKey: R2_ACCESS_KEY_ID!,
          secret: R2_SECRET_ACCESS_KEY!,
          endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
          region: 'auto',
          bucket: R2_BUCKET!,
          forcePathStyle: true,
        }),
      },
    }),
  })

  return { egressId: info.egressId, filepath }
}

export async function stopRecording(egressId: string): Promise<void> {
  await egressClient.stopEgress(egressId)
}

export async function verifyRecordingObject(
  filepath: string,
): Promise<boolean> {
  if (!RECORDINGS_CONFIGURED) {
    throw new Error('Recording storage is not configured.')
  }

  const result = await r2Client.send(
    new HeadObjectCommand({
      Bucket: R2_BUCKET!,
      Key: filepath,
    }),
  )

  return (result.ContentLength ?? 0) > 0
}
export async function buildRecordingSignedUrl(
  filepath: string,
): Promise<string> {
  if (!RECORDINGS_CONFIGURED) {
    throw new Error('Recording storage is not configured.')
  }

  const command = new GetObjectCommand({
    Bucket: R2_BUCKET!,
    Key: filepath,
  })

  return getSignedUrl(r2Client, command, {
    expiresIn: 3600,
  })
}
