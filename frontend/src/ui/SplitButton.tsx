import { type ReactNode } from 'react';
import { CaretDown } from '../components/icons';
import { Button, buttonClass, type ButtonProps } from './Button';
import { ChoiceMenu } from './ChoiceMenu';

/** One action with its variants: the button does what it says, and the arrow beside it opens `menu` (`ChoiceMenu`
 *  items), whose choices relabel the button or run another action. The arrow stays usable while the button is not: what
 *  the action will be can be chosen before it can be done. */
export function SplitButton({ menuLabel, menu, variant = 'secondary', ...button }: ButtonProps & { menuLabel: string; menu: ReactNode }) {
  return <span className="ui-split-button">
    <Button variant={variant} {...button} />
    <ChoiceMenu triggerLabel={menuLabel} triggerClassName={buttonClass({ variant, size: button.size, iconOnly: true }, 'ui-split-button__more')} trigger={<CaretDown size={16} aria-hidden="true" />}>
      {menu}
    </ChoiceMenu>
  </span>;
}
