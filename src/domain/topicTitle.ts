import { uk } from '@/i18n/uk';
import { isBodyArea } from '@/data/bodyAreas';
import { BLOOD_ALL, LAST_YEAR, type TopicId } from './doctorTopics';

export function topicTitle(t: TopicId): string {
  if (t === BLOOD_ALL) return uk.doctor.topicBloodAll;
  if (t === LAST_YEAR) return uk.doctor.topicLastYear;
  const a = t.replace(/^area:/, '');
  return isBodyArea(a) ? uk.bodyAreas[a] : a;
}
