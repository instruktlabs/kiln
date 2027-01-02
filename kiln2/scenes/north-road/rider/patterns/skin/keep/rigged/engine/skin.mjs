// soft(form, look): a closed skin. It is meshed when the asset is built; its form answers questions before that.
import { Thing } from './base.mjs';
export class Skin extends Thing {
  constructor(form, look) {
    super('skin');
    Object.assign(this, { form, look });
  }
  surface(from, toward) {
    return this.form.surface(from, toward);
  }
}
export const soft = (form, look) => {
  if (!look?.isLook) throw new Error('soft: needs a look last, such as soft(flesh, skin)');
  return new Skin(form, look);
};
