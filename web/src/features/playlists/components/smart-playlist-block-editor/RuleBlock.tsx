import type { SmartPlaylistFieldType, SmartPlaylistRule } from '../../../../types';
import { SMART_PLAYLIST_FIELDS } from '../../../../types';
import { Select } from '../../../../components/ui/kit/Select.js';
import { Input } from '../../../../components/ui/kit/Input.js';
import { Icon } from '../../../../components/ui/kit/Icon.js';
import { SuggestionField } from '../../../edit-entity/editors/SuggestionField.js';
import { getFieldType, isAutocompleteField, operatorsForType } from './smartPlaylistModel.js';

export function RuleBlock({
  rule,
  onFieldChange,
  onOperatorChange,
  onRuleValueChange,
  onRemove,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: {
  rule: SmartPlaylistRule;
  onFieldChange: (field: string) => void;
  onOperatorChange: (operator: SmartPlaylistRule['operator']) => void;
  onRuleValueChange: (value: SmartPlaylistRule['value']) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const fieldType = getFieldType(rule.field);
  const operators = operatorsForType(fieldType);
  const showValue = rule.operator !== 'isMissing' && rule.operator !== 'isPresent';

  return (
    <div className="flex items-center gap-2 rounded-item border border-outline bg-background p-3">
      <Select
              options={[...(SMART_PLAYLIST_FIELDS.map((f) => (
            ({ value: f.field, label: (f.label) })
          )))]}
              selectedKey={rule.field}
              onSelectionChange={onFieldChange}
              aria-label="Rule field"
              className="w-auto text-sm"
            />
      <Select
              options={[...(operators.map((o) => (
            ({ value: o.value, label: (o.label) })
          )))]}
              selectedKey={rule.operator}
              onSelectionChange={(value) => onOperatorChange(value as SmartPlaylistRule['operator'])}
              aria-label="Rule operator"
              className="w-auto text-sm"
            />
      {showValue && (
        <RuleValueInput
          field={rule.field}
          operator={rule.operator}
          fieldType={fieldType}
          value={rule.value}
          onChange={onRuleValueChange}
        />
      )}
      <div className="ml-auto flex items-center gap-0.5">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={!canMoveUp}
          aria-label="Move rule up"
          title="Move rule up"
          className="rounded-full aspect-square p-1 leading-none text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Icon name="chevron-up" size={18} />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={!canMoveDown}
          aria-label="Move rule down"
          title="Move rule down"
          className="rounded-full aspect-square p-1 leading-none text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Icon name="chevron-down" size={18} />
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove rule"
          title="Remove rule"
          className="rounded-full aspect-square p-1 leading-none text-on-surface-variant transition hover:bg-surface-container-high hover:text-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Icon name="delete" size={18} />
        </button>
      </div>
    </div>
  );
}

export function RuleValueInput({
  field,
  operator,
  fieldType,
  value,
  onChange,
}: {
  field: string;
  operator: SmartPlaylistRule['operator'];
  fieldType: SmartPlaylistFieldType;
  value?: SmartPlaylistRule['value'];
  onChange: (value: SmartPlaylistRule['value']) => void;
}) {
  if (fieldType === 'boolean') {
    return (
      <Select
              options={[{ value: 'true', label: 'True' }, { value: 'false', label: 'False' }]}
              selectedKey={value === true ? 'true' : 'false'}
              onSelectionChange={(next) => onChange(next === 'true')}
              aria-label="Rule value"
              className="w-auto text-sm"
            />
    );
  }

  if (field === 'rating') {
    return (
      /* "__any" sentinel maps to any rating, so "any rating" rides
         the '__any' sentinel and maps back to undefined. */
      <Select
              options={[{ value: '__any', label: 'Any rating' }, ...([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((r) => (
            ({ value: String(r), label: <> {r} {r === 1 ? 'star' : 'stars'} </> })
          )))]}
              selectedKey={value === undefined ? '__any' : String(value)}
              onSelectionChange={(next) => {
          if (next === '__any') {
            onChange(undefined);
            return;
          }
          const parsed = parseFloat(next);
          onChange(Number.isNaN(parsed) ? undefined : parsed);
        }}
              aria-label="Rule value"
              className="w-auto text-sm"
            />
    );
  }

  if (fieldType === 'number') {
    const isRange = operator === 'inTheRange';
    return (
      <Input
        type={isRange ? 'text' : 'number'}
        inputMode={isRange ? 'text' : 'decimal'}
        value={value === undefined || value === null ? '' : String(value)}
        onChange={(e) => {
          const trimmed = e.target.value.trim();
          if (trimmed === '') {
            onChange(undefined);
            return;
          }
          if (isRange) {
            onChange(trimmed);
            return;
          }
          const parsed = parseFloat(trimmed);
          onChange(Number.isNaN(parsed) ? trimmed : parsed);
        }}
        placeholder={isRange ? 'min,max' : 'value'}
        className="min-w-[20rem] flex-1 py-1.5 text-sm"
      />
    );
  }

  if (fieldType === 'date') {
    const isDays = operator === 'inTheLast' || operator === 'notInTheLast';
    const isRange = operator === 'inTheRange';
    return (
      <Input
        type={isDays ? 'number' : 'text'}
        inputMode={isDays ? 'numeric' : 'text'}
        value={value === undefined || value === null ? '' : String(value)}
        onChange={(e) => {
          const trimmed = e.target.value.trim();
          if (trimmed === '') {
            onChange(undefined);
            return;
          }
          if (isDays) {
            const parsed = parseInt(trimmed, 10);
            onChange(Number.isNaN(parsed) ? trimmed : parsed);
            return;
          }
          onChange(trimmed);
        }}
        placeholder={isDays ? 'days' : isRange ? 'date,date' : 'YYYY-MM-DD'}
        className="min-w-[20rem] flex-1 py-1.5 text-sm"
      />
    );
  }

  if (isAutocompleteField(field)) {
    return (
      <SuggestionField
        field={field}
        value={value === undefined || value === null ? '' : String(value)}
        onChangeValue={onChange}
        placeholder="value"
        aria-label="Rule value"
        inputClassName="min-w-[20rem] text-sm"
      />
    );
  }

  return (
    <Input
      value={value === undefined || value === null ? '' : String(value)}
      onChange={(e) => onChange(e.target.value)}
      placeholder="value"
      className="min-w-[20rem] flex-1 py-1.5 text-sm"
    />
  );
}
