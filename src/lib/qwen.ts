import { CATEGORIES } from "./rules";
export function qwenCategory(value:string){return Object.hasOwn(CATEGORIES,value)?value:null;}
export function validateQwenDraft(value:unknown):string|null{
  if(typeof value!=="string")return null;
  const s=value.trim();
  if(s.length<30||s.length>650||!s.endsWith("?"))return null;
  if(/[\d<>]|https?:|www\.|@|R\$|\b(?:garantid[oa]s?|prometemos|sem site|não (?:tem|possui) site|desconto|gratuito|grátis)\b/i.test(s))return null;
  if(!/\bVorzeli\b/i.test(s)||! /\bsite[s]?\b/i.test(s))return null;
  return s;
}
