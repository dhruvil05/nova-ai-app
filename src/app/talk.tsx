import { Redirect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { useVoiceStore } from '@/store/voiceStore';

/** Opened by the home-screen widget (newnova://talk): starts a voice conversation in the chat. */
export default function TalkLink() {
  const db = useSQLiteContext();
  useEffect(() => {
    if (!useVoiceStore.getState().active) useVoiceStore.getState().start(db);
  }, [db]);
  return <Redirect href="/" />;
}
