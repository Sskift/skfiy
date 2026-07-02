import type { HTMLAttributes } from "react";

function joinClassNames(...names: Array<string | undefined>): string {
  return names.filter(Boolean).join(" ");
}

function Root({
  className,
  variant,
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: string }) {
  return (
    <div
      {...props}
      className={joinClassNames(className, "card")}
      data-variant={variant}
    />
  );
}

function Header({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={className} />;
}

function Content({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={className} />;
}

function Title({
  className,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 {...props} className={joinClassNames(className, "card__title")} />;
}

function Description({
  className,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return <p {...props} className={joinClassNames(className, "card__description")} />;
}

export const Card = {
  Root,
  Header,
  Content,
  Title,
  Description
};
