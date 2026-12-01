/*
 * Dashboard type and spacing scale (tokens: src/styles/tokens.css, utilities: theme.css).
 *
 * Typography
 *   Page title        h1/h4 `.workspace-title` (globals.css)
 *   Section / panel   `text-base font-semibold tracking-tight` (Panel's CardTitle; home and gallery cards)
 *   Card / item title `text-sm font-medium`
 *   Item subtitle     `text-xs text-muted-foreground` (URLs, field hints under a control, counts)
 *   Paragraph hint    `text-sm text-muted-foreground` (panel hints, screen intros, empty states, dialog notes)
 *   Overline          `text-2xs tracking-wide text-muted-foreground uppercase`
 *   Stat number       `text-3xl leading-none font-medium tabular-nums`
 *   Field error       `text-xs text-destructive`
 *   Form label        the Label primitive as is
 *   Exceptions: brand wordmark, avatar overlay, live preview samples ("Aa"), the inline-edited profile name.
 *
 * Radius: `rounded-lg` cards, panels and list rows; `rounded-md` thumbnails and small custom controls;
 *   `rounded-full` pills, avatars, Buttons (their default). Input/Select/Textarea keep their primitive radius.
 * Spacing: `gap-3` between stacked cards, `gap-4` between form fields, `gap-1.5` label → control;
 *   panels pad with `--card-spacing: 6`, large stand-alone cards `p-5 sm:p-6`.
 */
import type { ComponentProps, ReactNode } from "react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type PanelProps = Omit<ComponentProps<typeof Card>, "title"> & {
  title?: ReactNode;
  /** Buttons at the right end of the title row. */
  actions?: ReactNode;
  /** Muted explanation under the title. */
  hint?: ReactNode;
};

/** Section card used throughout the editor and products pages (the demo's `.panel`). */
export function Panel({
  title,
  actions,
  hint,
  className,
  children,
  ...props
}: PanelProps) {
  return (
    <Card
      className={cn(
        "gap-3.5 rounded-lg [--card-spacing:--spacing(6)]",
        className,
      )}
      {...props}
    >
      {(title || actions || hint) && (
        <CardHeader>
          {title && (
            <CardTitle className="text-base font-semibold tracking-tight">
              {title}
            </CardTitle>
          )}
          {hint && <CardDescription>{hint}</CardDescription>}
          {actions && (
            <CardAction className="flex flex-wrap gap-1.5">
              {actions}
            </CardAction>
          )}
        </CardHeader>
      )}
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Rounded status pill with a dot: green when published, amber when there are unpublished changes. */
export function StatusPill({
  dirty = false,
  className,
  children,
  ...props
}: ComponentProps<"span"> & { dirty?: boolean }) {
  return (
    <span
      data-slot="status-pill"
      data-dirty={dirty || undefined}
      className={cn(
        "inline-flex items-center gap-2 rounded-full bg-muted px-3.5 py-1.75 text-xs",
        className,
      )}
      {...props}
    >
      <i
        className={cn(
          "size-2 rounded-full",
          dirty ? "bg-warning" : "bg-success",
        )}
      />
      <span>{children}</span>
    </span>
  );
}
