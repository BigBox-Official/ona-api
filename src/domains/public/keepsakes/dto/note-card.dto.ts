import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { NOTE_NAMES } from './create-keepsake.dto';
import type { NoteNames } from '../utils/keepsake-content';
import {
  NOTE_CARD_VARIANTS,
  type NoteCardVariant,
} from '../template/note-card-page';

export class NoteCardDto {
  @ApiPropertyOptional({
    enum: NOTE_NAMES,
    default: 'first',
    description:
      'Sign the note with the main guest’s `first` name (the default) or their `full` name.',
  })
  @IsOptional()
  @IsIn(NOTE_NAMES, { message: 'Choose first names or full names.' })
  noteNames?: NoteNames;

  @ApiPropertyOptional({
    enum: NOTE_CARD_VARIANTS,
    description:
      'The look: `paper` (the invitation’s light page), `accent` (its main colour as the background) or `deep` (the Signature keepsake’s deep colour). Left out, one is picked at random.',
  })
  @IsOptional()
  @IsIn(NOTE_CARD_VARIANTS, { message: 'Choose paper, accent or deep.' })
  style?: NoteCardVariant;
}
