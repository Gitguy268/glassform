# Motion checklist

Use this list when reviewing a page. One line for each principle.

1. Exaggeration. Push key moments a little past real-world physics, but only the key ones.
2. Origin awareness. Menus and popovers grow from the button that opened them (`transform-origin`).
3. Staggering. Lists come in one item after another (`data-fx-stagger`, `--fx-stagger`). Keep the total under 400 ms.
4. Squash and stretch. Buttons squash a little when pressed (`.fx-press`).
5. Rubber banding. Dragging past an edge should feel resistant, not stop dead.
6. Doherty threshold. Answer every input within 100 ms. Show a pending state if the work takes longer.
7. Anticipation. A small move before the big one, such as the drop in `.fx-rise`.
8. Fitts's law. Make frequent targets big and near: 44 px or more, at the edges of the screen.
9. Slow in, slow out. Never use linear easing on UI. Use `--fx-ease-out`.
10. Hick's law. Fewer choices means faster decisions, so hide the rare options.
11. Follow-through. Let things settle past their target, using `--fx-ease-spring`.
12. Arcs. Things that move far travel on a curve, not a straight line.
13. Von Restorff effect. Exactly one element stands out on each screen, usually the main CTA.
14. Timing. Small moves take 150–250 ms. Large ones take 300–600 ms.
15. Interruptible motion. Use CSS transitions, not keyframes, for state, so a new input can reverse the motion mid-way.
16. Secondary action. A small extra motion supports the main one, such as an icon nudge on hover.
17. Solid drawing. Keep shadows and light consistent, as if every element were a real object.
18. Frequency of use. The more often something happens, the less it animates.
19. Peak-end rule. Polish the best moment and the last moment, such as success states and the footer.

Always:
- `prefers-reduced-motion` gives a static page.
- Sounds stay off until the visitor turns them on.
