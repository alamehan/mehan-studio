import { CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";

/** The head of one Director's Desk step card: "Step N of 4", its title and an optional aside. */
export function DeskStepHead(props: {
  n: number;
  stepOf: string;
  title: string;
  titleId: string;
  icon: ReactNode;
  done?: string | null;
  aside?: ReactNode;
}) {
  return (
    <div className="ms-desk-card-head">
      <div>
        <span className="ms-eyebrow">{props.stepOf}</span>
        <h3 id={props.titleId}>
          {props.icon}
          {props.title}
          {props.done ? (
            <span className="ms-badge is-success">
              <CheckCircle2 size={12} aria-hidden="true" />
              {props.done}
            </span>
          ) : null}
        </h3>
      </div>
      {props.aside}
    </div>
  );
}
