import {
  ViewTransition,
  type ReactNode,
  type ViewTransitionClass,
} from "react";

export function PageTransition({
  children,
  update,
}: {
  children: ReactNode;
  update?: ViewTransitionClass;
}) {
  return (
    <ViewTransition
      name="linktree-page"
      default="none"
      enter="linktree-page-fade"
      exit="linktree-page-fade"
      share="linktree-page-fade"
      update={update}
    >
      {children}
    </ViewTransition>
  );
}
