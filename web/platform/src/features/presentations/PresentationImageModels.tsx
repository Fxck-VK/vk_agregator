import { Button } from "@/components/ui/Button/Button";
import { storyCopy as copy } from "@/i18n/presentation-story";
import type { ImageModel } from "@/lib/web-api/contracts";
import styles from "./PresentationImageModels.module.css";

const featured = ["gpt_image_2", "nano_banana_pro", "nano_banana_3"];

export function byPresentationModel(a: { model: ImageModel }, b: { model: ImageModel }) {
  function rank(id: string) {
    const index = featured.indexOf(id);
    return index < 0 ? featured.length : index;
  }
  return rank(a.model.id) - rank(b.model.id);
}

export function PresentationImageModels({ models, selected, label, onChange, disabled }: {
  models: ImageModel[];
  selected: string;
  label: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const others = models.filter(item => !featured.includes(item.id));
  const active = featured.includes(selected);
  return <div className={styles.group} role="group" aria-label={label}>
    {models.filter(item => featured.includes(item.id)).map(item =>
      <Button key={item.id} variant="outline" aria-pressed={item.id === selected}
        disabled={disabled} onClick={() => onChange(item.id)}>{item.name}</Button>)}
    {others.length > 0 && <select aria-label={label} tabIndex={0} value={active ? "" : selected} disabled={disabled}
      onChange={event => onChange(event.target.value)}>
      {active && <option value="" disabled>{copy.otherModels}</option>}
      {others.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>}
    {selected === "nano_banana_3" && <span className={styles.notice}>{copy.devPrice}</span>}
  </div>;
}
