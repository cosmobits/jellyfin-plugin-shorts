import { qualityLabels, type Quality } from '../core/quality';

export function QualityOptions() {
  return (Object.keys(qualityLabels) as Quality[]).map(value =>
    <option key={value} value={value}>{qualityLabels[value]}</option>);
}
