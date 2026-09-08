"use client";
import {useEffect,useId,useRef,type ReactNode} from "react";
import {reportT} from "@/lib/i18n/reports";
export function Modal({title,children,onClose,busy=false}:{title:string;children:ReactNode;onClose:()=>void;busy?:boolean}) {
 const ref=useRef<HTMLDialogElement>(null);const titleId=useId();
 useEffect(()=>{const dialog=ref.current;const previous=document.activeElement as HTMLElement|null;dialog?.showModal();return()=>{dialog?.close();previous?.focus();};},[]);
 return <dialog ref={ref} className="report-modal" aria-labelledby={titleId} onCancel={(e)=>{e.preventDefault();if(!busy)onClose();}}><div className="report-modal__header"><h2 id={titleId}>{title}</h2><button type="button" className="button" onClick={onClose} disabled={busy} aria-label={reportT("close")}>×</button></div>{children}</dialog>;
}
