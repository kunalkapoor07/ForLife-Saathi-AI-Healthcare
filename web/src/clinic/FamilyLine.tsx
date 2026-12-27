import type { FamilyContact } from '../../../shared/types.ts';
import { Icon } from '../ui/icons.tsx';

/** Who the patient shares with. The number is there only when the patient agreed that the clinic may call it. */
export function FamilyLine({ contact }: { contact: FamilyContact | undefined }) {
  if (!contact) return null;
  return (
    <p>
      The patient shared their plan with {contact.name} ({contact.relation}).{' '}
      {contact.phone
        ? <a className="inline-flex min-h-11 items-center gap-1 font-semibold" href={`tel:${contact.phone}`}><Icon name="phone" size={17} />Call {contact.name}, {contact.phone}</a>
        : 'No phone number was given.'}
    </p>
  );
}
