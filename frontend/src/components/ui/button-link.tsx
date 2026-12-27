import type { ComponentProps } from "react"
import { Button } from "./button"

type Props = ComponentProps<"a"> & Pick<ComponentProps<typeof Button>, "variant">

export function ButtonLink({ variant = "default", ...props }: Props) {
  return <Button asChild variant={variant}><a {...props} /></Button>
}
