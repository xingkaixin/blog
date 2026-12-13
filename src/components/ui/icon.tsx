type IconProps = {
  svg: string;
  size?: number;
  class?: string;
};

export function Icon(props: IconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 256 256"
      fill="currentColor"
      width={props.size ?? "1em"}
      height={props.size ?? "1em"}
      class={props.class}
      innerHTML={props.svg.slice(props.svg.indexOf(">") + 1, props.svg.lastIndexOf("</svg>"))}
    />
  );
}
