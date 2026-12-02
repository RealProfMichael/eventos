import { BadRequestException } from '@nestjs/common';
import { EVENT_IMAGE_MAX_BYTES, type EventImageType } from '@eventos/shared';

const pngHeader = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

export function identifyEventImage(buffer: Buffer | undefined): EventImageType {
  if (!buffer || buffer.length > EVENT_IMAGE_MAX_BYTES)
    throw new BadRequestException('Vyberte obrázek ve formátu JPG, PNG nebo WebP do 1 MB.');
  if (buffer.length >= 33 && buffer.subarray(0, 16).equals(pngHeader)) return 'image/png';
  if (
    buffer.length > 16 &&
    buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) &&
    buffer.at(-2) === 0xff &&
    buffer.at(-1) === 0xd9
  )
    return 'image/jpeg';
  if (
    buffer.length >= 20 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.readUInt32LE(4) === buffer.length - 8 &&
    buffer.toString('ascii', 8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(buffer.toString('ascii', 12, 16))
  )
    return 'image/webp';
  throw new BadRequestException('Soubor není platný obrázek JPG, PNG nebo WebP.');
}
