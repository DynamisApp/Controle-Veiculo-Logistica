-- Nova função: Administrador (cadastra usuários e edita o checklist; não autoriza nem decide)
alter type perfil_usuario add value if not exists 'administrador';
