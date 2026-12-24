import { headers } from 'next/headers';
import type { Language } from '@application/dtos/svoyak.dto';
import { languageOf } from './svoyak-text';

/** For server pages: the language the browser asks for. */
export const requestLanguage = async (): Promise<Language> =>
  languageOf((await headers()).get('accept-language'));
