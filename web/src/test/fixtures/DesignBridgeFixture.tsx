import * as React from 'react';
import { Button } from '../../components/ui/kit/Button.js';
import { Checkbox } from '../../components/ui/kit/Checkbox.js';
import { RadioGroup, RadioField } from '../../components/ui/kit/RadioGroup.js';
import { Switch } from '../../components/ui/kit/Switch.js';
import { ScrollArea } from '../../components/ui/kit/ScrollArea.js';
import { Separator } from '../../components/ui/kit/Separator.js';
import { Tooltip, TooltipTrigger } from '../../components/ui/kit/Tooltip.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog.js';

export default function DesignBridgeFixture() {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [radioValue, setRadioValue] = React.useState('one');
  const [checkSelected, setCheckSelected] = React.useState(false);
  const [switchOn, setSwitchOn] = React.useState(false);

  return (
    <main className="min-h-screen bg-background p-8 text-on-surface">
      <h1 className="mb-6 font-display text-xl font-semibold">Design bridge fixture</h1>
      <div className="flex flex-wrap items-center gap-4">
        <Button data-fix="btn-primary" variant="primary">
          Save
        </Button>
        <Button data-fix="btn-outline" variant="outline">
          Cancel
        </Button>
        <Button data-fix="btn-destructive" variant="destructive">
          Delete
        </Button>
        <Button data-fix="btn-disabled" isDisabled>
          Disabled
        </Button>
        <Button data-fix="btn-loading" isPending>
          Saving…
        </Button>
        <Button data-fix="dialog-open" variant="ghost" onPress={() => setDialogOpen(true)}>
          Open dialog
        </Button>
      </div>

      <Separator className="my-6" />

      <div className="flex flex-wrap items-start gap-8">
        <Checkbox
          data-fix="checkbox"
          label="Bridge checkbox"
          isSelected={checkSelected}
          onChange={setCheckSelected}
        />
        <Switch
          isSelected={switchOn}
          onChange={setSwitchOn}
          label="Bridge switch"
        />
        <RadioGroup aria-label="Bridge radio" value={radioValue} onChange={setRadioValue}>
          <RadioField value="one" label="First option" />
          <RadioField value="two" label="Second option" />
        </RadioGroup>
        <TooltipTrigger>
          <Button variant="ghost">Info</Button>
          <Tooltip>Supplemental tooltip</Tooltip>
        </TooltipTrigger>
        <ScrollArea className="h-24 w-40 overflow-y-auto border border-outline p-2" data-fix="scroll-area">
          <div className="h-48">Scrollable content</div>
        </ScrollArea>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent data-fix="dialog">
          <DialogHeader>
            <DialogTitle>Fixture dialog</DialogTitle>
            <DialogDescription>
              Elevation and scrim register probe for the bridge spec.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-on-surface-variant">Dialog body.</p>
          <DialogFooter>
            <Button variant="ghost" onPress={() => setDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
