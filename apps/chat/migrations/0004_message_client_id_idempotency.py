from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('chat', '0003_reaction'),
    ]

    operations = [
        migrations.AddConstraint(
            model_name='message',
            constraint=models.UniqueConstraint(
                fields=('conversation', 'sender', 'client_id'),
                name='unique_message_client_id_per_sender',
            ),
        ),
    ]
