/**
 * Removes every opening and closing `tag` from untrusted text, so it cannot leave the tag that isolates it in a prompt.
 * Repeats until nothing changes: removing a nested tag can form a new one.
 */
export function stripTag(text: string, tag: string): string {
    const pattern = new RegExp(`</?${tag}(?![\\w-])[^>]*>`, 'gi');
    let previous;
    do {
        previous = text;
        text = text.replace(pattern, '');
    } while (text !== previous);
    return text;
}
