import type { ComponentProps } from "react"
import { cn } from "cn"
import { inputClass } from "./input-style"

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} data-slot="input" className={cn(inputClass, className)} />
}
