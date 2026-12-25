import type { Metadata } from 'next';
import { PLAYER_NAME_MAX_LENGTH } from '@application/dtos/player-input-limits';
import { JoinScreen } from '@components/svoyak/join-form';
import { requestLanguage } from '@lib/svoyak-request-language';
import { svoyakText } from '@lib/svoyak-text';

const MAX_CODE_LENGTH = 20;

type JoinPageProps = {
  searchParams: Promise<{ code?: string | string[]; name?: string | string[] }>;
};

/** One value of the address, cut to what its field takes. */
const prefill = (value: string | string[] | undefined, max: number): string =>
  typeof value === 'string' ? value.slice(0, max) : '';

export async function generateMetadata(): Promise<Metadata> {
  const { gameName, join } = svoyakText[await requestLanguage()];
  return { title: `${join.title} — ${gameName}` };
}

export default async function SvoyakJoinPage({ searchParams }: JoinPageProps) {
  const { code, name } = await searchParams;
  return (
    <JoinScreen
      initialCode={prefill(code, MAX_CODE_LENGTH).toUpperCase()}
      initialName={prefill(name, PLAYER_NAME_MAX_LENGTH)}
      initialLanguage={await requestLanguage()}
    />
  );
}
