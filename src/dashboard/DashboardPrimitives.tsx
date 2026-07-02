import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  ReactNode
} from "react";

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

function DashboardButton({
  className,
  isDisabled,
  onPress,
  size: _size,
  type = "button",
  variant: _variant,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  isDisabled?: boolean;
  onPress?: () => void;
  size?: "sm";
  variant?: "outline";
}) {
  return (
    <button
      {...props}
      className={joinClassNames(className, "button")}
      disabled={isDisabled ?? props.disabled}
      onClick={(event) => {
        props.onClick?.(event);
        if (!event.defaultPrevented) {
          onPress?.();
        }
      }}
      type={type}
    />
  );
}

function SkeletonRoot({
  className,
  animationType: _animationType,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  animationType?: "pulse";
}) {
  return (
    <div
      {...props}
      aria-hidden="true"
      className={joinClassNames(className, "skeleton")}
    />
  );
}

export const Card = {
  Root,
  Header,
  Content,
  Title,
  Description
};

export const Button = DashboardButton;

export const Skeleton = {
  Root: SkeletonRoot
};
