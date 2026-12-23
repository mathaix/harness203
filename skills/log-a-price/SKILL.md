---
name: log-a-price
description: Record a product’s price and availability. On a schedule, log the first reading and changes to a destination you choose.
allowed-tools: send_data
---
Read the product name, current price with currency and stock status on this page.
If you cannot identify the product or price, explain what is missing and do not send anything.
Unless the user asks otherwise, record the first reading and any change in price or availability.
Use the most recent confirmed delivery for comparison. If a previous delivery was refused, the value was not recorded. Never repeat an unconfirmed delivery automatically.
When send_data is available, use it once for a reading to record. Include product, price and in_stock.
For scheduled checks, finish with report_result. Put price and availability in the value, and flag changes as news.
In ordinary Chat, use make_table so the user can review and send the row themselves.
