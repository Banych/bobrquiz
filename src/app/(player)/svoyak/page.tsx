import type { Metadata } from 'next';
import { JoinScreen } from '@components/svoyak/join-form';
import { requestLanguage } from '@lib/svoyak-request-language';
import { svoyakText } from '@lib/svoyak-text';

const MAX_CODE_LENGTH = 20;

type JoinPageProps = {
  searchParams: Promise<{ code?: string | string[] }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const { gameName, join } = svoyakText[await requestLanguage()];
  return { title: `${join.title} — ${gameName}` };
}

export default async function SvoyakJoinPage({ searchParams }: JoinPageProps) {
  const { code } = await searchParams;
  return (
    <JoinScreen
      initialCode={
        typeof code === 'string'
          ? code.slice(0, MAX_CODE_LENGTH).toUpperCase()
          : ''
      }
      initialLanguage={await requestLanguage()}
    />
  );
}
