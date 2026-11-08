import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { MusicTrackDto } from '@prisma-generated/dto';

/** Full-length files are only sent with the published invitation. */
export class MusicTrackEntity extends PickType(MusicTrackDto, [
  'id',
  'title',
  'version',
  'durationSec',
  'sampleUrl',
]) {}
